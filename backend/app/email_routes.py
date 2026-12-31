
import os
import httpx
from datetime import datetime, timezone
from email.utils import parseaddr

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import update
from sqlalchemy.orm import Session

from . import ai, pipeline
from .auth import current_user, require_admin
from .db import get_session
from .models import (
    AppSetting,
    Donor,
    EmailDraft,
    Transaction,
    CommunicationEmailDraft,
)

router = APIRouter(prefix="/emails", tags=["Email Drafts"])


class GenerateEmailRequest(BaseModel):
    transaction_id: str


class EditEmailRequest(BaseModel):
    recipient: str = Field(min_length=3, max_length=200)
    subject: str = Field(min_length=1, max_length=250)
    body: str = Field(min_length=1, max_length=10000)


def now():
    return datetime.now(timezone.utc)


def valid_email(address):
    _, parsed = parseaddr(address.strip())
    return bool(
        parsed
        and "@" in parsed
        and "." in parsed.rsplit("@", 1)[-1]
    )


def draft_dict(draft):
    return {
        "id": draft.id,
        "transaction_id": draft.transaction_id,
        "recipient": draft.recipient,
        "subject": draft.subject,
        "body": draft.body,
        "status": draft.status,
        "created_by": draft.created_by,
        "approved_by": draft.approved_by,
        "created_at": draft.created_at,
        "approved_at": draft.approved_at,
        "sent_at": draft.sent_at,
        "last_error": draft.last_error,
        "attempts": draft.attempts,
    }


# Send email through Resend HTTPS API.
# Function name retained for compatibility with existing routes.
def send_gmail(recipient, subject, body):
    api_key = os.getenv("RESEND_API_KEY", "").strip()

    if not api_key:
        raise RuntimeError(
            "RESEND_API_KEY is not configured in the backend environment."
        )

    sender = os.getenv(
        "RESEND_FROM_EMAIL",
        "onboarding@resend.dev",
    ).strip()

    if not sender:
        raise RuntimeError("RESEND_FROM_EMAIL is empty.")

    try:
        response = httpx.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "from": f"DaanSetu <{sender}>",
                "to": [recipient],
                "subject": subject,
                "text": body,
            },
            timeout=30.0,
        )

        if response.status_code not in (200, 201, 202):
            raise RuntimeError(
                f"Resend API error ({response.status_code}): "
                f"{response.text[:1500]}"
            )

        result = response.json()

        if not result.get("id"):
            raise RuntimeError(
                f"Resend did not return an email ID: {result}"
            )

        return result["id"]

    except httpx.TimeoutException:
        raise RuntimeError("Resend email request timed out.")

    except httpx.HTTPError as exc:
        raise RuntimeError(
            f"Could not connect to Resend: {exc}"
        )


# ============================================================
# DONOR THANK-YOU EMAILS
# ============================================================

# 1. Generate an email using verified transaction details.
@router.post("/generate")
def generate_email(
    request: GenerateEmailRequest,
    s: Session = Depends(get_session),
    user=Depends(current_user),
):
    txn = s.get(Transaction, request.transaction_id)

    if not txn:
        raise HTTPException(404, "Transaction not found.")

    if not txn.donor_id or txn.match_status != "matched":
        raise HTTPException(
            409,
            "Only verified, matched transactions can generate thank-you emails.",
        )

    donor = s.get(Donor, txn.donor_id)

    if not donor:
        raise HTTPException(404, "Linked donor not found.")

    recipient = (donor.email or "").strip()

    if not valid_email(recipient):
        raise HTTPException(
            400,
            "The linked donor has no valid email address.",
        )

    amount = round(float(txn.amount), 2)
    campaign = (txn.campaign or "our cause")[:100]
    donation_date = str(txn.date or "")[:30]

    fallback = (
        "Dear Donor,\n\n"
        f"Thank you for your contribution of Rs. {amount:.2f} "
        f"towards {campaign} on {donation_date}. "
        "Your support means a great deal to our cause.\n\n"
        "With gratitude,\nDaanSetu Team"
    )

    # Donor identity and contact details are never sent to Ollama.
    prompt = (
        "Write a warm, professional donor thank-you email. "
        "Use only these verified details:\n"
        f"Amount: Rs. {amount:.2f}\n"
        f"Campaign: {campaign}\n"
        f"Date: {donation_date}\n"
        "Do not invent facts, tax benefits, receipts or promises. "
        "Do not add a subject line. Write only the email body."
    )

    setting = s.get(AppSetting, "local_ai_enabled")
    ai_enabled = not setting or setting.value.lower() == "true"

    body, provider = (
        ai.generate(prompt, fallback)
        if ai_enabled
        else (fallback, "template")
    )

    draft = EmailDraft(
        transaction_id=txn.id,
        recipient=recipient,
        subject="Thank you for supporting our cause",
        body=body,
        status="draft",
        created_by=user.username,
    )

    s.add(draft)
    s.flush()

    pipeline.audit(
        s,
        user.username,
        "email_draft_created",
        "email_draft",
        str(draft.id),
        transaction_id=txn.id,
        provider=provider,
    )

    s.commit()
    s.refresh(draft)

    result = draft_dict(draft)
    result["provider"] = provider
    return result


# 2. List email drafts.
@router.get("")
def list_emails(
    s: Session = Depends(get_session),
    user=Depends(current_user),
):
    drafts = (
        s.query(EmailDraft)
        .order_by(EmailDraft.created_at.desc())
        .limit(200)
        .all()
    )
    return [draft_dict(d) for d in drafts]


# 3. Edit a draft.
@router.put("/{draft_id}")
def edit_email(
    draft_id: int,
    request: EditEmailRequest,
    s: Session = Depends(get_session),
    user=Depends(current_user),
):
    draft = s.get(EmailDraft, draft_id)

    if not draft:
        raise HTTPException(404, "Email draft not found.")

    if draft.status != "draft":
        raise HTTPException(
            409,
            "Only draft emails can be edited. Recover failed drafts first.",
        )

    if user.role != "admin" and draft.created_by != user.username:
        raise HTTPException(
            403,
            "You can edit only your own drafts.",
        )

    if not valid_email(request.recipient):
        raise HTTPException(400, "Invalid recipient email address.")

    draft.recipient = request.recipient.strip()
    draft.subject = request.subject.strip()
    draft.body = request.body.strip()

    pipeline.audit(
        s,
        user.username,
        "email_draft_edited",
        "email_draft",
        str(draft.id),
    )

    s.commit()
    s.refresh(draft)
    return draft_dict(draft)


# 4. Recover a failed draft. Admin only.
@router.post("/{draft_id}/recover")
def recover_failed_email(
    draft_id: int,
    s: Session = Depends(get_session),
    user=Depends(require_admin),
):
    draft = s.get(EmailDraft, draft_id)

    if not draft:
        raise HTTPException(404, "Email draft not found.")

    if draft.status != "failed":
        raise HTTPException(
            409,
            "Only failed emails can be recovered.",
        )

    # Recovery does NOT send an email.
    # Previous attempt count is preserved.
    draft.status = "draft"
    draft.last_error = ""
    draft.approved_by = None
    draft.approved_at = None
    draft.sent_at = None

    pipeline.audit(
        s,
        user.username,
        "email_draft_recovered",
        "email_draft",
        str(draft.id),
        previous_attempts=draft.attempts,
    )

    s.commit()
    s.refresh(draft)
    return draft_dict(draft)


# 5. Admin approves a draft.
@router.post("/{draft_id}/approve")
def approve_email(
    draft_id: int,
    s: Session = Depends(get_session),
    user=Depends(require_admin),
):
    draft = s.get(EmailDraft, draft_id)

    if not draft:
        raise HTTPException(404, "Email draft not found.")

    if draft.status != "draft":
        raise HTTPException(
            409,
            "Only draft emails can be approved.",
        )

    if not valid_email(draft.recipient):
        raise HTTPException(400, "Invalid recipient email address.")

    draft.status = "approved"
    draft.approved_by = user.username
    draft.approved_at = now()

    pipeline.audit(
        s,
        user.username,
        "email_draft_approved",
        "email_draft",
        str(draft.id),
    )

    s.commit()
    s.refresh(draft)
    return draft_dict(draft)


# 6. Admin sends an approved email.
@router.post("/{draft_id}/send")
def send_email(
    draft_id: int,
    s: Session = Depends(get_session),
    user=Depends(require_admin),
):
    # Atomically claim the draft to prevent duplicate sends.
    result = s.execute(
        update(EmailDraft)
        .where(
            EmailDraft.id == draft_id,
            EmailDraft.status == "approved",
        )
        .values(
            status="sending",
            attempts=EmailDraft.attempts + 1,
            last_error="",
        )
        .execution_options(synchronize_session=False)
    )

    s.commit()

    if result.rowcount != 1:
        raise HTTPException(
            409,
            "Email is not approved, is already sending, or has already been sent.",
        )

    s.expire_all()
    draft = s.get(EmailDraft, draft_id)

    if not draft:
        raise HTTPException(404, "Email draft not found.")

    try:
        send_gmail(
            draft.recipient,
            draft.subject,
            draft.body,
        )

        draft.status = "sent"
        draft.sent_at = now()
        draft.last_error = ""

        pipeline.audit(
            s,
            user.username,
            "email_sent",
            "email_draft",
            str(draft.id),
            recipient=draft.recipient,
        )

        s.commit()
        s.refresh(draft)
        return draft_dict(draft)

    except Exception as exc:
        s.rollback()

        failed = s.get(EmailDraft, draft_id)

        if failed:
            failed.status = "failed"
            failed.last_error = str(exc)[:2000]

            pipeline.audit(
                s,
                user.username,
                "email_send_failed",
                "email_draft",
                str(failed.id),
                error=str(exc)[:500],
            )

            s.commit()

        raise HTTPException(
            502,
            "Email sending failed. Check the saved error before attempting another send.",
        )


# ============================================================
# NGO COMMUNICATION EMAILS
# Separate from donor thank-you emails
# ============================================================

class GenerateCommunicationRequest(BaseModel):
    recipient: str = Field(min_length=3, max_length=200)
    subject: str = Field(min_length=1, max_length=250)
    purpose: str = Field(min_length=3, max_length=3000)


class EditCommunicationRequest(BaseModel):
    recipient: str = Field(min_length=3, max_length=200)
    subject: str = Field(min_length=1, max_length=250)
    purpose: str = Field(min_length=1, max_length=3000)
    body: str = Field(min_length=1, max_length=10000)


def communication_dict(draft):
    return {
        "id": draft.id,
        "recipient": draft.recipient,
        "subject": draft.subject,
        "purpose": draft.purpose,
        "body": draft.body,
        "status": draft.status,
        "created_by": draft.created_by,
        "approved_by": draft.approved_by,
        "created_at": draft.created_at,
        "approved_at": draft.approved_at,
        "sent_at": draft.sent_at,
        "last_error": draft.last_error,
        "attempts": draft.attempts,
    }


# 1. Generate a new NGO communication email.
@router.post("/communications/generate")
def generate_communication_email(
    request: GenerateCommunicationRequest,
    s: Session = Depends(get_session),
    user=Depends(current_user),
):
    recipient = request.recipient.strip()
    subject = request.subject.strip()
    purpose = request.purpose.strip()

    if not valid_email(recipient):
        raise HTTPException(400, "Enter a valid recipient email address.")

    fallback = (
        f"Dear Recipient,\n\n"
        f"We are writing to you regarding {subject}.\n\n"
        f"{purpose}\n\n"
        "Please feel free to contact our team if you need any further "
        "information.\n\n"
        "Regards,\nDaanSetu Team"
    )

    prompt = (
        "Write a professional, clear and polite email on behalf of an NGO. "
        "The email must be suitable for formal communication. "
        "Use the subject and purpose below as context. "
        "Do not invent dates, statistics, promises, events, payment details, "
        "or facts that were not supplied. Do not include an email subject "
        "inside the body. Return only the email body.\n\n"
        f"SUBJECT:\n{subject}\n\n"
        f"PURPOSE AND INSTRUCTIONS:\n{purpose}\n\n"
        "Write the email body now."
    )

    setting = s.get(AppSetting, "local_ai_enabled")
    ai_enabled = not setting or setting.value.lower() == "true"

    body, provider = (
        ai.generate(prompt, fallback)
        if ai_enabled
        else (fallback, "template")
    )

    draft = CommunicationEmailDraft(
        recipient=recipient,
        subject=subject,
        purpose=purpose,
        body=body,
        status="draft",
        created_by=user.username,
    )

    s.add(draft)
    s.flush()

    pipeline.audit(
        s,
        user.username,
        "communication_email_created",
        "communication_email",
        str(draft.id),
        provider=provider,
    )

    s.commit()
    s.refresh(draft)

    result = communication_dict(draft)
    result["provider"] = provider
    return result


# 2. List communication drafts for Admin and Staff.
@router.get("/communications")
def list_communication_emails(
    s: Session = Depends(get_session),
    user=Depends(current_user),
):
    drafts = (
        s.query(CommunicationEmailDraft)
        .order_by(CommunicationEmailDraft.created_at.desc())
        .limit(200)
        .all()
    )
    return [communication_dict(draft) for draft in drafts]


# 3. Edit a communication draft.
@router.put("/communications/{draft_id}")
def edit_communication_email(
    draft_id: int,
    request: EditCommunicationRequest,
    s: Session = Depends(get_session),
    user=Depends(current_user),
):
    draft = s.get(CommunicationEmailDraft, draft_id)

    if not draft:
        raise HTTPException(404, "Communication email draft not found.")

    if draft.status != "draft":
        raise HTTPException(409, "Only draft emails can be edited.")

    if user.role != "admin" and draft.created_by != user.username:
        raise HTTPException(403, "You can edit only your own drafts.")

    if not valid_email(request.recipient):
        raise HTTPException(400, "Invalid recipient email address.")

    draft.recipient = request.recipient.strip()
    draft.subject = request.subject.strip()
    draft.purpose = request.purpose.strip()
    draft.body = request.body.strip()

    pipeline.audit(
        s,
        user.username,
        "communication_email_edited",
        "communication_email",
        str(draft.id),
    )

    s.commit()
    s.refresh(draft)
    return communication_dict(draft)


# 4. Admin recovers a failed email. Recovery does not send it.
@router.post("/communications/{draft_id}/recover")
def recover_communication_email(
    draft_id: int,
    s: Session = Depends(get_session),
    user=Depends(require_admin),
):
    draft = s.get(CommunicationEmailDraft, draft_id)

    if not draft:
        raise HTTPException(404, "Communication email draft not found.")

    if draft.status != "failed":
        raise HTTPException(409, "Only failed emails can be recovered.")

    draft.status = "draft"
    draft.last_error = ""
    draft.approved_by = None
    draft.approved_at = None
    draft.sent_at = None

    pipeline.audit(
        s,
        user.username,
        "communication_email_recovered",
        "communication_email",
        str(draft.id),
    )

    s.commit()
    s.refresh(draft)
    return communication_dict(draft)


# 5. Only Admin can approve.
@router.post("/communications/{draft_id}/approve")
def approve_communication_email(
    draft_id: int,
    s: Session = Depends(get_session),
    user=Depends(require_admin),
):
    draft = s.get(CommunicationEmailDraft, draft_id)

    if not draft:
        raise HTTPException(404, "Communication email draft not found.")

    if draft.status != "draft":
        raise HTTPException(409, "Only draft emails can be approved.")

    if not valid_email(draft.recipient):
        raise HTTPException(400, "Invalid recipient email address.")

    draft.status = "approved"
    draft.approved_by = user.username
    draft.approved_at = now()

    pipeline.audit(
        s,
        user.username,
        "communication_email_approved",
        "communication_email",
        str(draft.id),
    )

    s.commit()
    s.refresh(draft)
    return communication_dict(draft)


# 6. Only Admin can send an approved email.
@router.post("/communications/{draft_id}/send")
def send_communication_email(
    draft_id: int,
    s: Session = Depends(get_session),
    user=Depends(require_admin),
):
    result = s.execute(
        update(CommunicationEmailDraft)
        .where(
            CommunicationEmailDraft.id == draft_id,
            CommunicationEmailDraft.status == "approved",
        )
        .values(
            status="sending",
            attempts=CommunicationEmailDraft.attempts + 1,
            last_error="",
        )
        .execution_options(synchronize_session=False)
    )

    s.commit()

    if result.rowcount != 1:
        raise HTTPException(
            409,
            "Email is not approved, is already sending, or has already been sent.",
        )

    s.expire_all()
    draft = s.get(CommunicationEmailDraft, draft_id)

    if not draft:
        raise HTTPException(404, "Communication email draft not found.")

    try:
        send_gmail(draft.recipient, draft.subject, draft.body)

        draft.status = "sent"
        draft.sent_at = now()
        draft.last_error = ""

        pipeline.audit(
            s,
            user.username,
            "communication_email_sent",
            "communication_email",
            str(draft.id),
            recipient=draft.recipient,
        )

        s.commit()
        s.refresh(draft)
        return communication_dict(draft)

    except Exception as exc:
        s.rollback()

        failed = s.get(CommunicationEmailDraft, draft_id)

        if failed:
            failed.status = "failed"
            failed.last_error = str(exc)[:2000]

            pipeline.audit(
                s,
                user.username,
                "communication_email_send_failed",
                "communication_email",
                str(failed.id),
                error=str(exc)[:500],
            )

            s.commit()

        raise HTTPException(
            502,
            "Email sending failed. Check the saved error before retrying.",
        )