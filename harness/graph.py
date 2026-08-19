#!/usr/bin/env python3
"""Mutexed build → browser-judge → same-model fix → review graph.

LangGraph-shaped pipeline as a single-process state machine. Local runtimes
that can load only one model at a time cannot fan out LLM nodes; the
interesting primitive is the unload barrier, not parallel agents.

  python3 -m harness.graph
  python3 -m harness.graph --measure-only
  python3 -m harness.graph --only qwen --fix-turns 1
  python3 -m harness.graph --continue-from results/run-YYYYMMDD-HHMMSS
"""

from __future__ import annotations

import argparse
import json
import os
import re
import select
import shutil
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROMPTS = ROOT / "prompts"
sys.path.insert(0, str(ROOT))

from harness.judge import feedback_packet, run_gauntlet  # noqa: E402
from harness.ollama_util import ollama, unload_all  # noqa: E402

try:
    import yaml
except ImportError as exc:  # pragma: no cover
    raise SystemExit("PyYAML required: pip install -r requirements.txt") from exc

AIDER = os.environ.get("AIDER", "aider")


def stamp() -> str:
    return datetime.now().strftime("%Y%m%d-%H%M%S")


def log(msg: str) -> None:
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)


def load_config(path: Path | None) -> dict:
    candidates = [path] if path else [ROOT / "config.yaml", ROOT / "config.example.yaml"]
    for cand in candidates:
        if cand and cand.is_file():
            data = yaml.safe_load(cand.read_text(encoding="utf-8")) or {}
            data["_path"] = str(cand)
            return data
    raise SystemExit("no config.yaml or config.example.yaml")


def apps(cfg: dict) -> dict:
    return cfg.get("apps") or {}


def next_round_index(parent: Path) -> int:
    nums = []
    for path in parent.glob("round*"):
        match = re.match(r"round(\d+)$", path.name)
        if match:
            nums.append(int(match.group(1)))
    return (max(nums) + 1) if nums else 1


def extract_heading_block(md: str, title: str) -> str:
    lines = md.splitlines()
    start = None
    for i, line in enumerate(lines):
        if re.match(rf"^##\s+{re.escape(title)}\s*$", line, re.I):
            start = i
            break
    if start is None:
        return ""
    end = len(lines)
    for j in range(start + 1, len(lines)):
        if lines[j].startswith("## "):
            end = j
            break
    return "\n".join(lines[start:end]).strip()


def previous_round_dir(app_out: Path, round_i: int) -> Path:
    return app_out.parents[1] / f"round{round_i - 1}"


def install_gauntlet(app_dir: Path) -> None:
    shutil.copyfile(PROMPTS / "GAUNTLET.md", app_dir / "GAUNTLET.md")


def build_message(cfg: dict, round_i: int, app_key: str, app_out: Path) -> str:
    base = (PROMPTS / "BUILD.md").read_text(encoding="utf-8")
    extras: list[str] = []
    if round_i <= 1:
        return base
    prev = previous_round_dir(app_out, round_i)
    metrics = prev / app_key / "after_fix.json"
    if not metrics.is_file():
        metrics = prev / app_key / "after.json"
    review = prev / "review.md"
    extras.append(f"\nThis is gauntlet round {round_i}. Last browser packet:\n")
    if metrics.is_file():
        raw = json.loads(metrics.read_text(encoding="utf-8"))
        extras.append(json.dumps(feedback_packet(raw), indent=2))
        extras.append("\n")
    label = apps(cfg)[app_key]["label"]
    if review.is_file():
        text = review.read_text(encoding="utf-8")
        extras.append("\nYour bugs from the reviewer (ignore other models):\n")
        extras.append(extract_heading_block(text, f"{label} bugs") or "(none)")
        extras.append("\n\nApply ONLY this patch list:\n")
        extras.append(extract_heading_block(text, f"Next {label} patch") or "(none)")
        extras.append("\n")
    return base + "".join(extras)


def fix_message(metrics: dict) -> str:
    base = (PROMPTS / "FIX.md").read_text(encoding="utf-8")
    packet = json.dumps(feedback_packet(metrics), indent=2)
    hud = (metrics.get("hud_text") or "").strip()
    return f"{base}\n\n## Judge packet\n```json\n{packet}\n```\n\n## HUD\n{hud or '(empty)'}\n"


def run_aider(cfg: dict, app_key: str, out_dir: Path, message: str, log_stem: str) -> dict:
    app = apps(cfg)[app_key]
    app_dir = ROOT / app["dir"]
    install_gauntlet(app_dir)
    msg_path = out_dir / f"{log_stem}_message.md"
    msg_path.write_text(message, encoding="utf-8")
    log_path = out_dir / f"{log_stem}.log"
    timeout = int(cfg.get("aider_timeout") or 900)
    cmd = [
        AIDER,
        "--yes-always",
        "--no-pretty",
        "--no-fancy-input",
        "--no-check-update",
        "--no-show-model-warnings",
        "--disable-playwright",
        "--no-suggest-shell-commands",
        "--map-tokens",
        "0",
        "--edit-format",
        "whole",
        "--model",
        app["aider_model"],
        "--weak-model",
        app["aider_model"],
        "--file",
        "game.js",
        "--file",
        "index.html",
        "--read",
        "SPEC.md",
        "--read",
        "GAUNTLET.md",
        "--message-file",
        str(msg_path),
        "--llm-history-file",
        str(out_dir / f"{log_stem}.llm.jsonl"),
    ]
    env = os.environ.copy()
    env["OLLAMA_API_BASE"] = os.environ.get("OLLAMA_HOST", cfg.get("ollama_host") or "http://127.0.0.1:11434")
    env["OLLAMA_HOST"] = env["OLLAMA_API_BASE"]
    env["AIDER_NO_ANALYTICS"] = "1"
    env["AIDER_DISABLE_PLAYWRIGHT"] = "1"
    log(f"aider {app_key}/{log_stem} model={app['aider_model']}")
    t0 = time.time()
    rec: dict = {"ok": False, "returncode": -1, "seconds": 0, "log": str(log_path)}
    try:
        with log_path.open("w", encoding="utf-8") as fh:
            proc = subprocess.Popen(
                cmd, cwd=str(app_dir), env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT
            )
            assert proc.stdout is not None
            while True:
                if time.time() - t0 > timeout:
                    proc.kill()
                    fh.write("\n--- TIMEOUT ---\n")
                    rec = {"ok": False, "returncode": -1, "seconds": round(time.time() - t0, 1), "error": "timeout", "log": str(log_path)}
                    break
                ready, _, _ = select.select([proc.stdout], [], [], 1.0)
                if ready:
                    chunk = os.read(proc.stdout.fileno(), 4096)
                    if chunk:
                        text = chunk.decode("utf-8", "replace")
                        fh.write(text)
                        fh.flush()
                        sys.stdout.write(text)
                        sys.stdout.flush()
                        continue
                if proc.poll() is not None:
                    leftover = proc.stdout.read()
                    if leftover:
                        text = leftover.decode("utf-8", "replace")
                        fh.write(text)
                        sys.stdout.write(text)
                    rec = {
                        "ok": proc.returncode == 0,
                        "returncode": proc.returncode,
                        "seconds": round(time.time() - t0, 1),
                        "log": str(log_path),
                    }
                    break
            if proc.poll() is None:
                proc.kill()
    except Exception as exc:
        rec = {"ok": False, "returncode": -1, "seconds": round(time.time() - t0, 1), "error": str(exc)}
    log(f"aider {app_key}/{log_stem} done ok={rec.get('ok')} s={rec.get('seconds')}")
    return rec


def measure(cfg: dict, app_key: str, label: str, out_dir: Path) -> dict:
    app = apps(cfg)[app_key]
    app_dir = ROOT / app["dir"]
    dest = out_dir / f"{label}.json"
    shot = out_dir / f"{label}.png"
    log(f"measure {app_key}/{label}")
    result = run_gauntlet(
        app_dir,
        out_path=dest,
        screenshot=shot,
        max_volleys=int(cfg.get("max_volleys") or 100),
        max_ms=int(cfg.get("max_ms") or 45000),
    )
    src = app_dir / "game.js"
    if src.is_file():
        shutil.copyfile(src, out_dir / f"game.{label}.js")
        body = src.read_text(encoding="utf-8")
        result["export_start"] = bool(
            re.search(r"export\s+(?:async\s+)?function\s+start\b|export\s*\{[^}]*\bstart\b", body)
        )
        result["has_hook_src"] = "__pongGauntlet" in body
        dest.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    packet_path = out_dir / f"{label}.packet.json"
    packet_path.write_text(json.dumps(feedback_packet(result), indent=2) + "\n", encoding="utf-8")
    log(
        f"measure {app_key}/{label}: ok={result.get('ok')} reason={result.get('reason')} "
        f"volleys={result.get('volleys')} pageerrors={len(result.get('pageerrors') or [])}"
    )
    return result


def passed(metrics: dict, cfg: dict) -> bool:
    target = int(cfg.get("max_volleys") or 100)
    return int(metrics.get("volleys") or 0) >= target or metrics.get("reason") == "max_volleys"


def review(cfg: dict, run_dir: Path, results: dict) -> dict:
    unload_all()
    prompt = (PROMPTS / "REVIEW.md").read_text(encoding="utf-8")
    chunks = [prompt, "\n\n## Measured metrics\n"]
    for key, spec in apps(cfg).items():
        if key not in results:
            continue
        after = results[key].get("after_fix") or results[key].get("after") or {}
        chunks.append(f"\n### {key}\n```json\n")
        chunks.append(json.dumps(feedback_packet(after), indent=2))
        chunks.append("\n```\n")
        src = ROOT / spec["dir"] / "game.js"
        if src.is_file():
            body = src.read_text(encoding="utf-8")
            chunks.append(f"\n### {key} game.js ({len(body.splitlines())} lines)\n```js\n")
            chunks.append(body[:4000])
            chunks.append("\n```\n")
    user = "".join(chunks)
    (run_dir / "review.prompt.md").write_text(user, encoding="utf-8")
    log(f"review {cfg.get('review_model')} prompt_chars={len(user)}")
    t0 = time.time()
    try:
        resp = ollama(
            "/api/chat",
            {
                "model": cfg["review_model"],
                "messages": [
                    {"role": "system", "content": "Review local Pong implementations. Follow the heading template."},
                    {"role": "user", "content": user},
                ],
                "stream": False,
                "think": False,
                "keep_alive": "0",
                "options": {
                    "temperature": 0.2,
                    "num_ctx": int(cfg.get("review_num_ctx") or 16384),
                    "num_predict": int(cfg.get("review_num_predict") or 768),
                    "think": False,
                },
            },
            timeout=600,
        )
    except Exception as exc:
        text = f"## Verdict\n- winner: neither\n\nReview call failed: {exc}\n"
        (run_dir / "review.md").write_text(text, encoding="utf-8")
        return {"ok": False, "error": str(exc), "seconds": round(time.time() - t0, 1)}
    text = (resp.get("message") or {}).get("content") or ""
    (run_dir / "review.md").write_text(text, encoding="utf-8")
    log(f"review done chars={len(text)} s={round(time.time() - t0, 1)}")
    unload_all()
    return {"ok": bool(text.strip()), "seconds": round(time.time() - t0, 1), "chars": len(text)}


def selected(cfg: dict, only: str | None) -> list[str]:
    keys = list(apps(cfg))
    if only:
        if only not in keys:
            raise SystemExit(f"unknown app {only}; have {keys}")
        return [only]
    return keys


def run_round(cfg: dict, round_i: int, args: argparse.Namespace, parent: Path) -> dict:
    run_dir = parent / f"round{round_i}"
    run_dir.mkdir(parents=True, exist_ok=True)
    results: dict = {}
    keys = selected(cfg, args.only)

    if not args.skip_measure:
        for key in keys:
            app_out = run_dir / key
            app_out.mkdir(exist_ok=True)
            results.setdefault(key, {})["before"] = measure(cfg, key, "before", app_out)

    if not args.measure_only:
        for key in keys:
            unload_all()
            app_out = run_dir / key
            app_out.mkdir(exist_ok=True)
            msg = build_message(cfg, round_i, key, app_out)
            results.setdefault(key, {})["aider"] = run_aider(cfg, key, app_out, msg, "aider")
            after = measure(cfg, key, "after", app_out)
            results[key]["after"] = after
            for fix_i in range(args.fix_turns):
                if passed(after, cfg):
                    log(f"{key} reached target after {fix_i} fix turns")
                    break
                log(f"browser-fix {fix_i + 1}/{args.fix_turns} for {key} volleys={after.get('volleys')}")
                fix_msg = fix_message(after)
                results[key][f"aider_fix{fix_i + 1}"] = run_aider(
                    cfg, key, app_out, fix_msg, f"aider-fix{fix_i + 1}"
                )
                after = measure(cfg, key, f"after_fix{fix_i + 1}", app_out)
                results[key]["after_fix"] = after
            unload_all()

    if not args.measure_only and not args.skip_review and args.only is None:
        results["review"] = review(cfg, run_dir, results)

    summary = {
        "round": round_i,
        "dir": str(run_dir),
        "apps": {
            k: {
                "before": feedback_packet(v.get("before") or {}),
                "after": feedback_packet(v.get("after") or {}),
                "after_fix": feedback_packet(v.get("after_fix") or {}) if v.get("after_fix") else None,
                "aider": v.get("aider"),
            }
            for k, v in results.items()
            if k in apps(cfg)
        },
        "review_ok": (results.get("review") or {}).get("ok"),
    }
    (run_dir / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=None)
    parser.add_argument("--rounds", type=int, default=1)
    parser.add_argument("--only", default=None)
    parser.add_argument("--measure-only", action="store_true")
    parser.add_argument("--skip-measure", action="store_true")
    parser.add_argument("--skip-review", action="store_true")
    parser.add_argument("--fix-turns", type=int, default=None)
    parser.add_argument("--continue-from", type=Path, default=None)
    args = parser.parse_args()
    cfg = load_config(args.config)
    if args.fix_turns is not None:
        cfg["fix_turns"] = args.fix_turns
    else:
        args.fix_turns = int(cfg.get("fix_turns") or 1)

    if args.continue_from:
        parent = args.continue_from.resolve()
        start_round = next_round_index(parent)
    else:
        parent = ROOT / "results" / f"run-{stamp()}"
        start_round = 1
    parent.mkdir(parents=True, exist_ok=True)
    log(f"run dir {parent} start_round={start_round} config={cfg.get('_path')}")
    os.environ.setdefault("OLLAMA_HOST", cfg.get("ollama_host") or "http://127.0.0.1:11434")

    summaries = []
    n = 1 if args.measure_only else args.rounds
    for i in range(start_round, start_round + n):
        summaries.append(run_round(cfg, i, args, parent))
    (parent / "run.json").write_text(json.dumps({"summaries": summaries}, indent=2) + "\n", encoding="utf-8")
    log(f"done → {parent}")
    print(json.dumps(summaries, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
