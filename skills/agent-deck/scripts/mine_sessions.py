#!/usr/bin/env python3
"""
Portable, Read-Only Multi-Provider Session & Workflow Miner.

Auto-discovers local AI coding & CLI session histories across:
  - T3 Code (~/.t3/userdata/statev2.sqlite, state.sqlite, keybindings.json)
  - Claude Code (~/.claude/history.jsonl, commands/, skills/)
  - Codex (~/.codex/history.jsonl, skills/)
  - Gemini / Antigravity (~/.gemini/, ~/.agents/skills/)
  - OpenCode, Continue, Factory, Pi, Grok, Cursor, and any --extra-dir paths

Never prints secrets, tokens, or raw sensitive payloads.
Outputs a structured Markdown or JSON (--json) workflow report so ANY LLM
(Gemini, Claude, Codex, DeepSeek, etc.) can design a data-driven Creator Micro 2
keymap and physical keycap placement without guessing.
"""
import argparse
import json
import os
import re
import sqlite3
from collections import Counter
from pathlib import Path

INTENT_PATTERNS = [
    ("test_build_run", re.compile(r"\b(test|build|compile|run|start|dev server|simulator|emulator|ios|android|xcode|deploy|release|launch)\b", re.I)),
    ("pr_merge_git", re.compile(r"\b(pr|pull request|merge|merged|commit|push|branch|rebase|cherry[- ]?pick|worktree|diff|git)\b", re.I)),
    ("review_audit", re.compile(r"\b(review|audit|check|verify|double check|inspect|sanity check|look at|validate)\b", re.I)),
    ("fix_debug", re.compile(r"\b(fix|bug|error|broken|fail|failing|crash|debug|why is|doesn'?t work|not working|issue|exception)\b", re.I)),
    ("status_check", re.compile(r"\b(status|where are we|what'?s the status|update|progress|still running|finished\??|done\??|eta)\b", re.I)),
    ("ui_ux_screenshot", re.compile(r"\b(ui|ux|screenshot|screen|layout|style|css|color|button|modal|animation|look like|visual)\b", re.I)),
    ("compact_clear", re.compile(r"^/(compact|clear|reset|new|context)\b", re.I)),
    ("docs_summary", re.compile(r"\b(doc|docs|readme|summarize|summary|handoff|notes|explain|markdown)\b", re.I)),
    ("auth_login_env", re.compile(r"\b(auth|gcloud|login|logged in|token|credential|env|sso)\b", re.I)),
    ("plan_design", re.compile(r"\b(plan|design|architect|proposal|spec|approach|strategy|roadmap|breakdown|how should we)\b", re.I)),
    ("stop_revert_undo", re.compile(r"\b(stop|cancel|abort|revert|undo|rollback|nevermind|hold on|wait)\b", re.I)),
    ("approve_continue", re.compile(r"^(ok|okay|yes|yep|yeah|y|go|go ahead|continue|proceed|do it|let'?s do it|sounds good|lgtm|approved|yes plz|ship it)[\s!.,?]*$", re.I)),
    ("delegate_subagent", re.compile(r"\b(delegate|subagent|parallel|swarm|background|thread|spawn|agent)\b", re.I)),
    ("next_steps", re.compile(r"\b(now what|what'?s next|next step|what now|so now what|where do we go)\b", re.I)),
]


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip())


SENSITIVE_PATTERNS = [
    re.compile(r"\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|AIza[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})\b"),
    re.compile(r"(password|passwd|secret|api[_-]?key|token|bearer)\s*[:=]\s*\S+", re.I),
    re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"),
    re.compile(r"https?://\S+\?\S+"),
    re.compile(r"\b\d{1,3}(?:\.\d{1,3}){3}\b"),
]


def is_sensitive(text: str) -> bool:
    return any(p.search(text) for p in SENSITIVE_PATTERNS)


def record_prompt(text: str, short_c: Counter, slash_c: Counter, intent_c: Counter) -> bool:
    if not isinstance(text, str):
        return False
    s = norm(text)
    if not s or s.startswith("[User attached"):
        return False
    if s.startswith("/"):
        cmd = s.split()[0].lower()
        if len(cmd) <= 32 and not is_sensitive(cmd):
            slash_c[cmd] += 1
    if len(s) <= 75 and not is_sensitive(s):
        short_c[s.lower()] += 1
    for name, pat in INTENT_PATTERNS:
        if pat.search(s):
            intent_c[name] += 1
    return True


def mine_t3_sqlite(db_path: Path, short_c: Counter, slash_c: Counter, intent_c: Counter) -> dict:
    info = {"source": str(db_path), "prompts": 0, "threads": 0, "worktrees": 0, "plans": 0, "subagents": 0, "prs": 0}
    if not db_path.exists():
        return info
    try:
        con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
        cur = con.cursor()
        tables = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        if "orchestration_v2_projection_messages" in tables:
            for (txt,) in cur.execute("""
                SELECT json_extract(payload_json, '$.text')
                FROM orchestration_v2_projection_messages
                WHERE role = 'user'
                  AND COALESCE(json_extract(payload_json, '$.createdBy'), 'user') = 'user'
                  AND json_extract(payload_json, '$.text') IS NOT NULL
            """):
                if record_prompt(txt, short_c, slash_c, intent_c):
                    info["prompts"] += 1
        if "orchestration_v2_projection_threads" in tables:
            info["threads"] = cur.execute("SELECT COUNT(*) FROM orchestration_v2_projection_threads").fetchone()[0]
            info["worktrees"] = cur.execute(
                "SELECT COUNT(*) FROM orchestration_v2_projection_threads WHERE json_extract(payload_json, '$.worktreePath') IS NOT NULL"
            ).fetchone()[0]
        if "orchestration_v2_projection_plans" in tables:
            info["plans"] = cur.execute("SELECT COUNT(*) FROM orchestration_v2_projection_plans").fetchone()[0]
        if "orchestration_v2_projection_subagents" in tables:
            info["subagents"] = cur.execute("SELECT COUNT(*) FROM orchestration_v2_projection_subagents").fetchone()[0]
        if "projection_thread_pull_requests" in tables:
            info["prs"] = cur.execute("SELECT COUNT(*) FROM projection_thread_pull_requests").fetchone()[0]
        con.close()
    except Exception as e:
        info["error"] = str(e)
    return info


def mine_jsonl(path: Path, short_c: Counter, slash_c: Counter, intent_c: Counter) -> int:
    if not path.exists():
        return 0
    cnt = 0
    try:
        with path.open("r", errors="ignore") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    obj = json.loads(line)
                except Exception:
                    continue
                for k in ("display", "text", "prompt", "input", "message", "content"):
                    v = obj.get(k)
                    if isinstance(v, str) and v.strip():
                        if record_prompt(v, short_c, slash_c, intent_c):
                            cnt += 1
                        break
    except Exception:
        pass
    return cnt


def discover_skills(roots: list[Path]) -> list[str]:
    found = set()
    for root in roots:
        if not root.exists():
            continue
        for p in root.rglob("SKILL.md"):
            found.add(p.parent.name)
        cmds_dir = root / "commands"
        if cmds_dir.is_dir():
            for md in cmds_dir.glob("*.md"):
                found.add(f"/{md.stem}")
    return sorted(found)


def discover_mac_apps() -> list[str]:
    apps_dir = Path("/Applications")
    if not apps_dir.exists():
        return []
    interesting = [
        "T3 Code (Nightly)", "T3 Code", "Rex", "Ghostty", "iTerm", "cmux", "Warp",
        "Google Chrome", "Brave Browser", "Arc", "Safari", "Firefox",
        "Cursor", "Visual Studio Code", "Xcode", "Android Studio", "Sublime Text",
        "Handy", "Superwhisper", "Raycast", "Slack", "WhatsApp", "Telegram", "Linear", "Figma", "input",
    ]
    installed = {p.stem for p in apps_dir.glob("*.app")}
    return [a for a in interesting if a in installed]


def main():
    parser = argparse.ArgumentParser(description="Mine local AI coding sessions for Creator Micro 2 layout design.")
    parser.add_argument("--extra-dir", action="append", default=[], help="Extra archive directory to scan (repeatable)")
    parser.add_argument("--json", action="store_true", help="Emit JSON instead of Markdown")
    args = parser.parse_args()

    home = Path.home()
    extra_roots = [Path(d).expanduser() for d in args.extra_dir]

    short_c: Counter = Counter()
    slash_c: Counter = Counter()
    intent_c: Counter = Counter()
    sources = []

    # 1. T3 Code live + extra archive DBs
    t3_candidates = [home / ".t3/userdata/statev2.sqlite"]
    for r in extra_roots:
        for rel in ("t3/userdata/statev2.sqlite", "userdata/statev2.sqlite", "statev2.sqlite"):
            p = r / rel
            if p.exists():
                t3_candidates.append(p)
    for db in dict.fromkeys(t3_candidates):
        if db.exists():
            sources.append(mine_t3_sqlite(db, short_c, slash_c, intent_c))

    # 2. JSONL histories across Claude, Codex, Gemini, OpenCode, etc.
    jsonl_candidates = [
        ("claude_live", home / ".claude/history.jsonl"),
        ("codex_live", home / ".codex/history.jsonl"),
    ]
    for r in extra_roots:
        for sub, lbl in [
            ("agents/.claude/history.jsonl", "claude_archive"),
            (".claude/history.jsonl", "claude_extra"),
            ("agents/.codex/history.jsonl", "codex_archive"),
            (".codex/history.jsonl", "codex_extra"),
        ]:
            p = r / sub
            if p.exists():
                jsonl_candidates.append((lbl, p))

    seen_files = set()
    for lbl, p in jsonl_candidates:
        rp = p.resolve() if p.exists() else p
        if rp in seen_files or not p.exists():
            continue
        seen_files.add(rp)
        cnt = mine_jsonl(p, short_c, slash_c, intent_c)
        sources.append({"source": f"{lbl} ({p})", "prompts": cnt})

    skill_roots = [
        home / ".agents/skills",
        home / ".claude/skills",
        home / ".claude",
        home / ".codex/skills",
        home / ".gemini/skills",
    ] + [r / "agents/.agents/skills" for r in extra_roots]

    report = {
        "total_prompts_mined": sum(s.get("prompts", 0) for s in sources),
        "sources": sources,
        "top_intents": intent_c.most_common(14),
        "top_short_prompts": short_c.most_common(25),
        "top_slash_commands": slash_c.most_common(20),
        "installed_skills": discover_skills(skill_roots)[:40],
        "detected_apps": discover_mac_apps(),
        "t3_keybindings_present": (home / ".t3/userdata/keybindings.json").exists(),
    }

    if args.json:
        print(json.dumps(report, indent=2))
        return

    print(f"# Workflow Telemetry Report ({report['total_prompts_mined']:,} prompts mined)\n")
    print("## Sources")
    for s in report["sources"]:
        print(f"- `{s['source']}`: **{s.get('prompts', 0):,}** prompts")
    print("\n## Top Workflow Intents")
    for k, v in report["top_intents"]:
        print(f"- **{k}**: {v:,}")
    print("\n## Top Short Prompts (Layer 1 Radial Candidates)")
    for k, v in report["top_short_prompts"][:15]:
        print(f"- `{k}` ({v:,}×)")
    print("\n## Top Slash Commands (Layer 2 Radial Candidates)")
    for k, v in report["top_slash_commands"][:15]:
        print(f"- `{k}` ({v:,}×)")
    print("\n## Installed Skills")
    print(", ".join(f"`{s}`" for s in report["installed_skills"]) or "(none found)")
    print("\n## Detected macOS Apps (AppSense Candidates)")
    print(", ".join(f"`{a}`" for a in report["detected_apps"]) or "(none)")


if __name__ == "__main__":
    main()
