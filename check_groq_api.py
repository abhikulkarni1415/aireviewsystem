#!/usr/bin/env python3
"""Quick Groq API health check.

This script performs a small chat completion request to Groq and reports
whether your API key works.

Environment variable priority:
1) GROQ_API_KEY
2) VITE_AI_API_KEY

Model priority:
1) GROQ_MODEL
2) VITE_AI_MODEL
3) llama-3.1-8b-instant

The script also reads .env in the current working directory if present.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path


def load_dotenv_if_present(env_path: Path = Path(".env")) -> None:
    if not env_path.exists():
        return

    try:
        lines = env_path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return

    for raw_line in lines:
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue

        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            os.environ.setdefault(key, value)


def get_env_value(*keys: str, default: str = "") -> str:
    for key in keys:
        value = os.getenv(key)
        if value is not None and value.strip():
            return value.strip()
    return default


def main() -> int:
    load_dotenv_if_present()

    api_key = get_env_value("GROQ_API_KEY", "VITE_AI_API_KEY")
    model = get_env_value("GROQ_MODEL", "VITE_AI_MODEL", default="llama-3.1-8b-instant")

    if not api_key:
        print("Missing API key. Set GROQ_API_KEY or VITE_AI_API_KEY in .env.")
        return 1

    if api_key.startswith("TEMP_"):
        print("API key looks temporary. Add your real Groq API key first.")
        return 1

    endpoint = "https://api.groq.com/openai/v1/chat/completions"
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": "You are a connectivity check assistant."},
            {"role": "user", "content": "Reply with exactly: GROQ_OK"},
        ],
        "temperature": 0,
        "max_tokens": 16,
    }

    request = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            # Some networks/WAF rules block urllib's default user agent.
            "Accept": "application/json",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/124.0.0.0 Safari/537.36",
            "Authorization": f"Bearer {api_key}",
        },
    )

    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            body = response.read().decode("utf-8", errors="replace")

        parsed = json.loads(body)
        content = (
            parsed.get("choices", [{}])[0]
            .get("message", {})
            .get("content", "")
            .strip()
        )

        print("Groq API is working.")
        print(f"Model: {model}")
        if content:
            print(f"Response: {content}")

        return 0

    except urllib.error.HTTPError as exc:
        try:
            error_body = exc.read().decode("utf-8", errors="replace")
        except Exception:
            error_body = ""

        print(f"Groq API request failed with HTTP {exc.code}.")
        if error_body:
            print(error_body[:1200])
        return 1

    except urllib.error.URLError as exc:
        print(f"Network error while calling Groq API: {exc.reason}")
        return 1

    except Exception as exc:
        print(f"Unexpected error: {exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
