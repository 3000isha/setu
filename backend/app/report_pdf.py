"""Write a report as a PDF: header, key figures, summary, trend chart, campaign sections, breakdown charts, notes."""
import io
import os
from xml.sax.saxutils import escape

from reportlab.graphics.charts.barcharts import HorizontalBarChart, VerticalBarChart
from reportlab.graphics.shapes import Drawing, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from .report_text import inr, summary

FONTS = os.path.join(os.path.dirname(__file__), "assets", "fonts")
pdfmetrics.registerFont(TTFont("DV", os.path.join(FONTS, "DejaVuSans.ttf")))
pdfmetrics.registerFont(TTFont("DV-B", os.path.join(FONTS, "DejaVuSans-Bold.ttf")))
pdfmetrics.registerFontFamily("DV", normal="DV", bold="DV-B", italic="DV", boldItalic="DV-B")

NAVY, BLUE, TEAL = colors.HexColor("#0f2347"), colors.HexColor("#1d5fd0"), colors.HexColor("#12907f")
RED, MUTE, RULE, WASH = colors.HexColor("#b83232"), colors.HexColor("#5d6b85"), colors.HexColor("#dfe4ee"), colors.HexColor("#f5f7fb")
W = A4[0] - 36 * mm


def st(name, **kw):
    base = dict(fontName="DV", fontSize=9.5, leading=13.5, textColor=NAVY)
    base.update(kw)
    return ParagraphStyle(name, **base)


BODY, SMALL = st("body"), st("small", fontSize=8, leading=11, textColor=MUTE)
H2 = st("h2", fontName="DV-B", fontSize=13, leading=17, spaceBefore=14, spaceAfter=5)
H3 = st("h3", fontName="DV-B", fontSize=11.5, leading=15)


def short(v: float) -> str:
    if v >= 1e7:
        return f"â‚¹{v / 1e7:.1f}Cr"
    if v >= 1e5:
        return f"â‚¹{v / 1e5:.1f}L"
    if v >= 1e3:
        return f"â‚¹{v / 1e3:.0f}k" if v >= 1e4 else f"â‚¹{v / 1e3:.1f}k"
    return f"â‚¹{v:.0f}" if v else ""


def P(text, style=BODY):
    return Paragraph(escape(str(text)), style)


def _date(iso):
    from .reports import _fmt
    from datetime import date
    return _fmt(date.fromisoformat(iso)) if iso else ""


def delta(pct):
    if pct is None:
        return ("no earlier figure to compare", MUTE)
    return (f"{'â–²' if pct >= 0 else 'â–¼'} {abs(pct):g}% vs previous period", TEAL if pct >= 0 else RED)


def tile(label, value, note=None, color=MUTE):
    cells = [[P(label, st("tl", fontSize=8, textColor=MUTE))], [P(value, st("tv", fontName="DV-B", fontSize=15, leading=19))]]
    if note:
        cells.append([P(note, st("tn", fontSize=7.5, leading=10, textColor=color))])
    t = Table(cells, colWidths=[W / 4 - 6])
    t.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))
    return t


def vbars(points, w, h, color=BLUE, money=True):
    d = Drawing(w, h)
    if not points:
        return d
    c = VerticalBarChart()
    c.x, c.y, c.width, c.height = 44, 34, w - 54, h - 48
    c.data = [[p["amount"] if money else p["gifts"] for p in points]]
    c.categoryAxis.categoryNames = [p["label"] for p in points]
    c.categoryAxis.labels.fontName, c.categoryAxis.labels.fontSize = "DV", 7
    many = len(points) > 8
    c.categoryAxis.labels.angle = 40 if many else 0
    c.categoryAxis.labels.boxAnchor = "ne" if many else "n"
    c.categoryAxis.labels.dy = -2
    c.categoryAxis.strokeColor = RULE
    c.valueAxis.valueMin = 0
    c.valueAxis.labels.fontName, c.valueAxis.labels.fontSize = "DV", 7
    c.valueAxis.labelTextFormat = (lambda v: short(v) or "0") if money else (lambda v: f"{v:.0f}")
    c.valueAxis.visibleGrid, c.valueAxis.gridStrokeColor, c.valueAxis.strokeColor = 1, RULE, RULE
    c.bars[0].fillColor, c.bars[0].strokeColor = color, None
    c.groupSpacing = 4 if len(points) > 20 else 8
    if len(points) <= 14:
        c.barLabelFormat = (lambda v: short(v)) if money else (lambda v: f"{v:.0f}" if v else "")
        c.barLabels.nudge, c.barLabels.fontName, c.barLabels.fontSize = 6, "DV", 7
    d.add(c)
    return d


def hbars(items, w, color=BLUE):
    """items: [(label, value)]; labels get their own column so long names fit."""
    h = 22 + 20 * len(items)
    d = Drawing(w, h)
    if not items:
        return d
    c = HorizontalBarChart()
    c.x, c.y, c.width, c.height = 118, 8, w - 175, h - 14
    c.data = [[v for _, v in reversed(items)]]
    c.categoryAxis.categoryNames = [(l[:22] + "â€¦" if len(l) > 23 else l) for l, _ in reversed(items)]
    c.categoryAxis.labels.fontName, c.categoryAxis.labels.fontSize = "DV", 8
    c.categoryAxis.labels.boxAnchor, c.categoryAxis.labels.dx = "e", -4
    c.categoryAxis.strokeColor = RULE
    c.valueAxis.valueMin = 0
    c.valueAxis.visible = False
    c.bars[0].fillColor, c.bars[0].strokeColor = color, None
    c.barLabelFormat = lambda v: short(v)
    c.barLabels.nudge, c.barLabels.fontName, c.barLabels.fontSize, c.barLabels.boxAnchor = 22, "DV", 8, "w"
    c.barLabels.dx = -18
    c.groupSpacing = 6
    d.add(c)
    return d


def progress(pct, label, w=W):
    d = Drawing(w, 22)
    d.add(Rect(0, 12, w, 6, fillColor=RULE, strokeColor=None))
    d.add(Rect(0, 12, w * min(pct, 100) / 100, 6, fillColor=TEAL if pct >= 100 else BLUE, strokeColor=None))
    d.add(String(0, 1, label, fontName="DV", fontSize=7.5, fillColor=MUTE))
    return d


class Numbered(canvas.Canvas):
    def __init__(self, *a, generated="", **k):
        super().__init__(*a, **k)
        self._saved, self.generated = [], generated

    def showPage(self):
        self._saved.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        n = len(self._saved)
        for state in self._saved:
            self.__dict__.update(state)
            self.setStrokeColor(RULE)
            self.line(18 * mm, 14 * mm, A4[0] - 18 * mm, 14 * mm)
            self.setFont("DV", 7.5)
            self.setFillColor(MUTE)
            self.drawString(18 * mm, 9.5 * mm, f"Generated by DaanSetu on {self.generated}. Counts approved payments only.")
            self.drawRightString(A4[0] - 18 * mm, 9.5 * mm, f"Page {self._pageNumber} of {n}")
            super().showPage()
        super().save()


def build_pdf(r: dict, org: str = "UPAY", use_ai: bool = False) -> bytes:
    per, k = r["period"], r["kpis"]
    c, p, ch = k["current"], k["previous"], k["change"]
    scope = r["campaign_filter"] or "All campaigns"
    story = []
    head = Table([[P(org, st("o", fontSize=10, textColor=colors.HexColor("#b8c7ea")))],
                  [P("Fundraising report", st("t", fontName="DV-B", fontSize=24, leading=29, textColor=colors.white))],
                  [P(per["label"], st("pl", fontName="DV-B", fontSize=13, leading=17, textColor=colors.white))],
                  [P(f"{scope}  |  {_date(per['start'])} to {_date(per['end'])}", st("sc", fontSize=9, textColor=colors.HexColor("#b8c7ea")))]], colWidths=[W])
    head.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), NAVY), ("LEFTPADDING", (0, 0), (-1, -1), 14), ("TOPPADDING", (0, 0), (-1, -1), 3),
                              ("TOPPADDING", (0, 0), (-1, 0), 12), ("BOTTOMPADDING", (0, -1), (-1, -1), 12)]))
    story += [head, Spacer(1, 12)]

    d_total, col = delta(ch["total"])
    tiles = [[tile("Total raised", inr(c["total"]), d_total, col), tile("Gifts", str(c["gifts"]), delta(ch["gifts"])[0], delta(ch["gifts"])[1]),
              tile("Donors", str(c["donors"]), delta(ch["donors"])[0], delta(ch["donors"])[1]), tile("Average gift", inr(c["average"]), delta(ch["average"])[0], delta(ch["average"])[1])],
             [tile("Largest gift", inr(c["largest"])), tile("Repeat donors", f"{c['repeat_percent']}%", f"{c['repeat_donors']} gave more than once"),
              tile("First-time donors", str(k["new_donors"]), f"{k['returning_donors']} returning"), tile("Previous period", inr(p["total"]), r["previous_period"]["short"])]]
    kt = Table(tiles, colWidths=[W / 4] * 4, rowHeights=[None, None])
    kt.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.6, RULE), ("INNERGRID", (0, 0), (-1, -1), 0.6, RULE), ("BACKGROUND", (0, 0), (-1, -1), WASH),
                            ("LEFTPADDING", (0, 0), (-1, -1), 9), ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 8), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    story += [kt, P("Summary", H2), P(summary(r, use_ai)[0])]

    tl = r["timeline"]
    unit = {"day": "day", "week": "week", "month": "month"}[tl["granularity"]]
    story += [P(f"Giving by {unit}", H2), vbars(tl["points"], W, 170)]
    if c["gifts"]:
        story += [P(f"Amount raised in each {unit}. Highest: {inr(max(x['amount'] for x in tl['points']))}.", SMALL)]

    story += [P("Campaigns", H2)]
    if not r["campaigns"]:
        story.append(P("No campaigns had gifts or were running in this period."))
    for cp in r["campaigns"]:
        dates = (f"Runs {_date(cp['start_date'])} to {_date(cp['end_date'])}" if cp["start_date"] and cp["end_date"] else
                 f"Started {_date(cp['start_date'])}, ongoing" if cp["start_date"] else "Dates not recorded")
        meta = f"{dates}" + (f"  |  {cp['status'].capitalize()}" if cp["status"] else "")
        chg = delta(cp["change_percent"])
        stats = Table([[P("Raised in period", SMALL), P("Gifts", SMALL), P("Donors", SMALL), P("Average gift", SMALL), P("Share of total", SMALL), P("Change", SMALL)],
                       [P(inr(cp["total"]), st("v", fontName="DV-B", fontSize=10.5)), P(cp["gifts"], st("v2", fontName="DV-B", fontSize=10.5)), P(cp["donors"], st("v3", fontName="DV-B", fontSize=10.5)),
                        P(inr(cp["average"]) if cp["gifts"] else "-", st("v4", fontName="DV-B", fontSize=10.5)), P(f"{cp['share_percent']}%", st("v5", fontName="DV-B", fontSize=10.5)),
                        P(("â–² " if (cp["change_percent"] or 0) >= 0 else "â–¼ ") + f"{abs(cp['change_percent']):g}%" if cp["change_percent"] is not None else "-", st("v6", fontSize=9.5, textColor=chg[1]))]],
                      colWidths=[W * x for x in (0.22, 0.12, 0.12, 0.2, 0.16, 0.18)])
        stats.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))
        card = [P(cp["name"], H3), P(meta, SMALL), Spacer(1, 3),
                P(cp["description"] or "No description has been added for this campaign yet.", BODY if cp["description"] else SMALL), Spacer(1, 5), stats]
        if cp["goal"]:
            card += [Spacer(1, 4), progress(cp["goal_percent"], f"{cp['goal_percent']}% of the {inr(cp['goal'])} goal  ({inr(cp['raised_to_date'])} raised up to the end of this period)", W - 26)]
        box = Table([[card]], colWidths=[W])
        box.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.6, RULE), ("LEFTPADDING", (0, 0), (-1, -1), 10), ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                                 ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 8), ("LINEBEFORE", (0, 0), (0, -1), 3, BLUE)]))
        story += [KeepTogether([box]), Spacer(1, 7)]

    if c["gifts"]:
        if len(r["campaigns"]) > 1:
            story += [KeepTogether([P("Share of money raised, by campaign", H2), hbars([(x["name"], x["total"]) for x in r["campaigns"] if x["total"]], W)])]
        story += [KeepTogether([P("How gifts arrived", H2), hbars([(x["channel"].capitalize(), x["amount"]) for x in r["channels"]], W, TEAL),
                                P("Amount raised through each payment channel.", SMALL)])]
        story += [KeepTogether([P("Size of gifts", H2), vbars([{"label": b["label"], "amount": b["gifts"], "gifts": b["gifts"]} for b in r["gift_sizes"]], W, 150, colors.HexColor("#a8700a"), money=False),
                                P("Number of gifts in each size band.", SMALL)])]
    notes = list(r["notes"])
    story += [KeepTogether([P("About this report", H2), P(f"Prepared on {_date(r['generated_on'])} from approved payments in DaanSetu. No donor is named. "
                                                           f"The comparison is with {r['previous_period']['short']}."),
                            *[P("â€¢ " + n) for n in notes]])]
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=20 * mm,
                            title=f"{org} fundraising report: {per['label']}", author="DaanSetu")
    gen = _date(r["generated_on"])
    doc.build(story, canvasmaker=lambda *a, **kw: Numbered(*a, generated=gen, **kw))
    return buf.getvalue()


