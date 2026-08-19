"""Tiny Ollama HTTP helpers. One model at a time."""

from __future__ import annotations

import json
import os
import subprocess
import time
import urllib.error
import urllib.request


def host() -> str:
    return os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")


def ollama(path: str, payload: dict | None = None, timeout: float = 240.0) -> dict:
    url = host() + path
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, method="POST" if data else "GET")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", "replace")
        raise RuntimeError(f"HTTP {exc.code} {path}: {body[:500]}") from exc


def loaded_names() -> list[str]:
    try:
        data = ollama("/api/ps", timeout=10)
    except Exception:
        return []
    names = []
    for model in data.get("models") or []:
        name = model.get("name") or model.get("model")
        if name:
            names.append(name)
    return names


def unload_all() -> None:
    for name in loaded_names():
        try:
            subprocess.run(["ollama", "stop", name], check=False, timeout=30)
        except Exception:
            pass
        try:
            ollama("/api/generate", {"model": name, "keep_alive": 0}, timeout=30)
        except Exception:
            pass
    deadline = time.time() + 45
    while time.time() < deadline:
        if not loaded_names():
            time.sleep(1.0)
            return
        time.sleep(1.0)
