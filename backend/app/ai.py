
"""Privacy-conscious AI integration for DaanSetu.

Cloud: Gemini when GEMINI_API_KEY is configured.
Local: Ollama when no Gemini key is configured.
"""
import os
import httpx

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen3:1.7b")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")


def generate(prompt: str, fallback: str) -> tuple[str, str]:
    """Return generated text and provider name."""

    api_key = os.getenv("GEMINI_API_KEY", "").strip()

    # 1. Cloud generation through Gemini.
    if api_key:
        url = (
            "https://generativelanguage.googleapis.com/v1beta/"
            f"models/{GEMINI_MODEL}:generateContent"
        )

        try:
            response = httpx.post(
                url,
                headers={
                    "x-goog-api-key": api_key,
                    "Content-Type": "application/json",
                },
                json={
                    "contents": [
                        {"parts": [{"text": prompt}]}
                    ],
                    "generationConfig": {
                        "temperature": 0.7,
                        "maxOutputTokens": 1200,
                    },
                },
                timeout=90.0,
            )

            if response.status_code != 200:
                print(
                    f"Gemini API error: HTTP {response.status_code}: "
                    f"{response.text[:1500]}",
                    flush=True,
                )
                return fallback, "template"

            data = response.json()
            candidates = data.get("candidates", [])

            if candidates:
                parts = candidates[0].get("content", {}).get("parts", [])
                generated = "\n".join(
                    part.get("text", "")
                    for part in parts
                    if part.get("text")
                ).strip()

                if generated:
                    return generated, "gemini"

                print(
                    "Gemini returned no text. "
                    f"Candidate finish reason: "
                    f"{candidates[0].get('finishReason', 'unknown')}",
                    flush=True,
                )
            else:
                print(
                    "Gemini returned no candidates: "
                    f"{str(data.get('promptFeedback', data))[:1000]}",
                    flush=True,
                )

        except httpx.TimeoutException:
            print("Gemini request timed out.", flush=True)

        except httpx.HTTPError as exc:
            print(f"Gemini connection error: {exc}", flush=True)

        except (ValueError, KeyError, TypeError) as exc:
            print(f"Gemini response parsing error: {exc}", flush=True)

        # Do not try localhost Ollama on the cloud server.
        return fallback, "template"

    # 2. Local Ollama when no Gemini key is configured.
    try:
        response = httpx.post(
            f"{OLLAMA_URL.rstrip('/')}/api/generate",
            json={
                "model": OLLAMA_MODEL,
                "prompt": prompt,
                "stream": False,
            },
            timeout=120.0,
        )
        response.raise_for_status()

        generated = response.json().get("response", "").strip()

        if generated:
            return generated, "ollama"

        print("Ollama returned empty text.", flush=True)

    except httpx.TimeoutException:
        print("Ollama request timed out.", flush=True)

    except httpx.HTTPError as exc:
        print(f"Ollama connection error: {exc}", flush=True)

    except (ValueError, KeyError, TypeError) as exc:
        print(f"Ollama response parsing error: {exc}", flush=True)

    return fallback, "template"
