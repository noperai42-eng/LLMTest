#!/usr/bin/env python3
"""Headless Chromium judge for a local Pong app.

Serves the directory, opens index.html, calls window.__pongGauntlet.
No LLM. The numeric score is whatever the in-page hook reports, plus
console and page errors.

Usage:
  python3 -m harness.judge --dir apps/pong-qwen9b --out results/qwen.json
"""

from __future__ import annotations

import argparse
import json
import socket
import sys
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args) -> None:
        return


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def serve(directory: Path) -> tuple[ThreadingHTTPServer, threading.Thread, int]:
    port = free_port()
    handler = partial(QuietHandler, directory=str(directory))
    httpd = ThreadingHTTPServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, thread, port


def chromium_args() -> list[str]:
    args = ["--use-gl=angle", "--enable-webgl", "--ignore-gpu-blocklist"]
    if sys.platform == "darwin":
        args.append("--use-angle=metal")
    return args


def run_gauntlet(
    app_dir: Path,
    out_path: Path | None = None,
    screenshot: Path | None = None,
    max_volleys: int = 100,
    max_ms: int = 45000,
    poll_ms: int = 150,
) -> dict:
    from playwright.sync_api import sync_playwright

    app_dir = app_dir.resolve()
    index = app_dir / "index.html"
    result: dict = {
        "ok": False,
        "app_dir": str(app_dir),
        "hook": None,
        "reason": "init",
        "volleys": 0,
        "leftScore": 0,
        "rightScore": 0,
        "gameOver": False,
        "winner": None,
        "durationMs": 0,
        "ballSpeed": 0,
        "errors": [],
        "console": [],
        "pageerrors": [],
        "has_canvas": False,
        "webgl": False,
        "hud_text": "",
        "snapshot": None,
        "started_at": time.time(),
    }
    if not index.is_file():
        result["reason"] = "no_index"
        result["errors"].append(f"missing {index}")
        return _write(result, out_path)

    httpd, _thread, port = serve(app_dir)
    result["url"] = f"http://127.0.0.1:{port}/index.html"
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, args=chromium_args())
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            page.on(
                "console",
                lambda msg: result["console"].append({"type": msg.type, "text": msg.text[:400]}),
            )
            page.on("pageerror", lambda exc: result["pageerrors"].append(str(exc)[:500]))
            page.goto(result["url"], wait_until="domcontentloaded", timeout=15000)
            page.wait_for_timeout(400)
            try:
                result["webgl"] = bool(
                    page.evaluate(
                        """() => {
                          const c = document.createElement('canvas');
                          return !!(c.getContext('webgl') || c.getContext('webgl2'));
                        }"""
                    )
                )
            except Exception as exc:
                result["errors"].append(f"webgl_probe: {exc}")
            try:
                result["has_canvas"] = bool(page.evaluate("() => !!document.querySelector('canvas')"))
            except Exception as exc:
                result["errors"].append(f"canvas_probe: {exc}")

            hook_ok = False
            try:
                page.wait_for_function(
                    "() => window.__pongGauntlet && typeof window.__pongGauntlet.start === 'function'",
                    timeout=6000,
                )
                hook_ok = True
            except Exception:
                result["reason"] = "no_hook"
                result["errors"].append("window.__pongGauntlet.start not found")

            if hook_ok:
                started = page.evaluate(
                    """(opts) => {
                      try {
                        window.__pongGauntlet.start(opts);
                        return { ok: true, snapshot: window.__pongGauntlet.snapshot() };
                      } catch (e) {
                        return { ok: false, error: String(e && e.stack || e) };
                      }
                    }""",
                    {"ai": True, "maxVolleys": max_volleys, "maxMs": max_ms},
                )
                if not started.get("ok"):
                    result["reason"] = "start_throw"
                    result["errors"].append(started.get("error") or "start() threw")
                else:
                    deadline = time.time() + (max_ms / 1000.0) + 5.0
                    last = started.get("snapshot") or {}
                    while time.time() < deadline:
                        last = page.evaluate("() => window.__pongGauntlet.snapshot()") or {}
                        result["volleys"] = int(last.get("volleys") or 0)
                        result["snapshot"] = last
                        if last.get("running") is False and last.get("reason"):
                            break
                        if last.get("gameOver") and int(last.get("volleys") or 0) == 0:
                            if time.time() - result["started_at"] > 2.5:
                                break
                        if int(last.get("volleys") or 0) >= max_volleys:
                            break
                        page.wait_for_timeout(poll_ms)
                    result["hook"] = last.get("hook")
                    result["reason"] = last.get("reason") or (
                        "max_volleys" if result["volleys"] >= max_volleys else "timeout"
                    )
                    result["leftScore"] = last.get("leftScore") or 0
                    result["rightScore"] = last.get("rightScore") or 0
                    result["gameOver"] = bool(last.get("gameOver"))
                    result["winner"] = last.get("winner")
                    result["durationMs"] = last.get("durationMs") or 0
                    result["ballSpeed"] = last.get("ballSpeed") or 0
                    result["ok"] = result["volleys"] > 0 and result["reason"] != "crash"

            try:
                result["hud_text"] = (
                    page.evaluate("() => (document.body && document.body.innerText || '').slice(0, 400)")
                    or result.get("hud_text")
                    or ""
                )
            except Exception:
                pass
            if screenshot:
                screenshot.parent.mkdir(parents=True, exist_ok=True)
                try:
                    page.screenshot(path=str(screenshot), full_page=True)
                    result["screenshot"] = str(screenshot)
                except Exception as exc:
                    result["errors"].append(f"screenshot: {exc}")
            browser.close()
    except Exception as exc:
        result["reason"] = "runner_crash"
        result["errors"].append(str(exc)[:500])
    finally:
        httpd.shutdown()

    result["finished_at"] = time.time()
    result["wall_s"] = round(result["finished_at"] - result["started_at"], 2)
    if result["pageerrors"] and result["reason"] in {"no_hook", "init"}:
        result["reason"] = "pageerror"
    return _write(result, out_path)


def _write(result: dict, out_path: Path | None) -> dict:
    if out_path:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


def feedback_packet(m: dict) -> dict:
    """What we feed a builder. No URLs — Aider scrapes http:// under --yes-always."""
    keep = (
        "ok", "reason", "volleys", "leftScore", "rightScore", "winner",
        "durationMs", "ballSpeed", "has_canvas", "webgl", "hud_text",
        "errors", "pageerrors", "hook", "wall_s", "export_start", "has_hook_src",
        "gameOver",
    )
    packet = {k: m.get(k) for k in keep}
    cons = m.get("console") or []
    packet["console_errors"] = [
        c.get("text") if isinstance(c, dict) else str(c)
        for c in cons
        if isinstance(c, dict) and c.get("type") in {"error", "warning"}
    ][:8]
    return packet


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dir", required=True, type=Path)
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--screenshot", type=Path, default=None)
    parser.add_argument("--max-volleys", type=int, default=100)
    parser.add_argument("--max-ms", type=int, default=45000)
    args = parser.parse_args()
    result = run_gauntlet(
        args.dir,
        out_path=args.out,
        screenshot=args.screenshot,
        max_volleys=args.max_volleys,
        max_ms=args.max_ms,
    )
    print(json.dumps(feedback_packet(result), indent=2))
    return 0 if result.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
