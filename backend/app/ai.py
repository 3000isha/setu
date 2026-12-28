"""Privacy-conscious local Ollama integration for DaanSetu."""
import os
import httpx

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen3:1.7b")


def generate(prompt: str, fallback: str) -> tuple[str, str]:
    """Return (text, provider). Always fall back to a local template on errors."""
    try:
        response = httpx.post(
            f"{OLLAMA_URL.rstrip('/')}/api/generate",
            json={"model": OLLAMA_MODEL, "prompt": prompt, "stream": False},
            timeout=120.0,
        )
        response.raise_for_status()
        text = response.json().get("response", "").strip()
        if text:
            return text, "ollama"
    except (httpx.HTTPError, ValueError, KeyError):
        pass
    return fallback, "template"
