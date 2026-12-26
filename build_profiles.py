#!/usr/bin/env python3
"""
Declarative Single-Profile Generator & Installer for Work Louder Creator Micro 2 Pro.

Builds ONE clean profile ("Matrixy", Profile 0) with 5 color-coded AppSense layers:
  Layer 1 (Cyan)   : Agent Deck     -> auto-linked to T3 Code (Nightly) [2 inbox + 4 machine lights]
  Layer 2 (Purple) : Cockpit & Git  -> manual 1-tap from Layer 1
  Layer 3 (Amber)  : Founder & Apps -> manual 2x-tap (T3, Rex, Chrome, Slack, WhatsApp, Telegram, Xcode, Raycast)
  Layer 4 (Green)  : Rex Terminal   -> auto-linked to Rex
  Layer 5 (Blue)   : Browser PR     -> auto-linked to Google Chrome

Also exports `exports/Matrixy-profile.json` for backup/sharing, and with `--install`
cleanly replaces all profiles in Work Louder Input with `Matrixy` as Profile 0.
"""
import argparse
import copy
import json
import shutil
import subprocess
import time
from datetime import datetime
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
OUT_DIR = BASE_DIR / "exports"
BACKUP_DIR = BASE_DIR / "backups"
INPUT_STORAGE = Path.home() / "Library/Application Support/input/input_storage.json"

OUT_DIR.mkdir(parents=True, exist_ok=True)
BACKUP_DIR.mkdir(parents=True, exist_ok=True)

RELEASE = 0
PRESS = 1
CLICK = 2


def ki(keycode: str = "KC_NONE", delay: int = 0, action_type: int = PRESS) -> dict:
    return {"keycode": keycode, "delay": delay, "actionType": action_type}


def combo_inputs(mods: list[str], key: str, delay_ms: int = 10) -> list[dict]:
    seq = [ki(m, 0, PRESS) for m in mods]
    seq.append(ki(key, delay_ms, CLICK))
    seq.extend(ki(m, 0, RELEASE) for m in reversed(mods))
    return seq


def radial_sectors(keys_7: list[str]) -> dict:
    assert len(keys_7) == 7
    angles = [
        (0.1875, 0.3125),  # Bottom (Cancel: KI_X)
        (0.3125, 0.4375),  # Bottom-Left
        (0.4375, 0.5625),  # Left
        (0.5625, 0.6875),  # Top-Left
        (0.6875, 0.8125),  # Top
        (0.8125, 0.9375),  # Top-Right
        (0.9375, 0.0625),  # Right
        (0.0625, 0.1875),  # Bottom-Right
    ]
    sectors = [{"k": "KI_X", "a1": angles[0][0], "a2": angles[0][1]}]
    for idx, k in enumerate(keys_7, start=1):
        sectors.append({"k": k, "a1": angles[idx][0], "a2": angles[idx][1]})
    return {"type": "RADIAL", "sectors": sectors}


def make_lights(hex_color: str) -> dict:
    rgb_int = int(hex_color.lstrip("#"), 16)
    return {
        "backlight": {
            "effect": "solid",
            "brightness": 0.9,
            "speed": 0.5,
            "magic": 1,
            "color": rgb_int,
        },
        "underglow": {
            "effect": "solid",
            "brightness": 0.85,
            "speed": 0.5,
            "magic": 1,
            "color": rgb_int,
        },
    }


class Builder:
    def __init__(self, profile_name: str):
        self.profile_name = profile_name
        self.actions: list[dict] = []
        self.multiactions: list[dict] = []
        self.smart_actions: list[dict] = []
        self._aid = 1
        self._mid = 1
        self._sid = 1

    def action(self, name: str, mods: list[str], key: str) -> str:
        aid = self._aid
        self._aid += 1
        self.actions.append({
            "id": aid,
            "name": name,
            "color": None,
            "icon": None,
            "keyInputs": combo_inputs(mods, key),
        })
        return f"KA_{aid}"

    def multiaction(
        self,
        name: str,
        tap: str = "KC_NONE",
        hold: str = "KC_NONE",
        double_tap: str = "KC_NONE",
        tap_hold: str = "KC_NONE",
        tapping_terms: int = 200,
    ) -> str:
        mid = self._mid
        self._mid += 1
        self.multiactions.append({
            "id": mid,
            "name": name,
            "color": None,
            "icon": None,
            "tap": ki(tap),
            "onHold": ki(hold),
            "doubleTap": ki(double_tap),
            "tapHold": ki(tap_hold),
            "tappingTerms": tapping_terms,
        })
        return f"KM_{mid}"

    def smart_text(self, name: str, text: str) -> str:
        sid = self._sid
        self._sid += 1
        self.smart_actions.append({
            "id": sid,
            "name": name,
            "color": None,
            "icon": None,
            "type": "TEXT_STEP",
            "payload": {"text": text},
        })
        return f"SA_{sid}"

    def smart_app(self, name: str, app_name: str, app_path: str) -> str:
        sid = self._sid
        self._sid += 1
        self.smart_actions.append({
            "id": sid,
            "name": name,
            "color": None,
            "icon": None,
            "type": "APP_STEP",
            "payload": {"name": app_name, "path": app_path},
        })
        return f"SA_{sid}"

    def smart_api(self, name: str, identifier: str) -> str:
        sid = self._sid
        self._sid += 1
        self.smart_actions.append({
            "id": sid,
            "name": name,
            "color": None,
            "icon": None,
            "type": "API",
            "payload": {"id": identifier},
        })
        return f"SA_{sid}"

    def layer(
        self,
        layer_id: int,
        name: str,
        color_hex: str,
        grid: list[list[str]],
        encoder: list[str],
        joystick: dict,
        linked_app_id: int | None = None,
    ) -> dict:
        assert [len(r) for r in grid] == [2, 4, 4, 3]
        assert len(encoder) == 3
        obj = {
            "id": layer_id,
            "name": name,
            "color": color_hex,
            "layout": {
                "keymap": grid,
                "encoders": [encoder],
                "joystick": joystick,
            },
            "os": 0,
            "lights": make_lights(color_hex),
        }
        if linked_app_id is not None:
            obj["linkedAppId"] = linked_app_id
        return obj


def build_matrixy():
    b = Builder("Matrixy")

    linked_apps = [
        {"id": 1, "name": "T3 Code (Nightly)", "process": "T3 Code (Nightly)", "path": "/Applications/T3 Code (Nightly).app"},
        {"id": 2, "name": "Rex", "process": "Rex", "path": "/Applications/Rex.app"},
        {"id": 3, "name": "Google Chrome", "process": "Google Chrome", "path": "/Applications/Google Chrome.app"},
        {"id": 4, "name": "Brave Browser", "process": "Brave Browser", "path": "/Applications/Brave Browser.app"},
    ]

    # --- Shared Voice & Core Shortcuts ---
    handy_dictate = b.action("Handy Dictate (Cmd+')", ["KC_LGUI"], "KC_QUOT")
    t3_dictate = b.action("T3 Raw Audio (Cmd+Shift+D)", ["KC_LGUI", "KC_LSFT"], "KC_D")
    ma_mic = b.multiaction("Mic: Tap Handy / 2x T3 Audio", tap=handy_dictate, double_tap=t3_dictate)

    # --- T3 Code Actions ---
    send_next = b.action("Send & Next Thread (Cmd+Enter)", ["KC_LGUI"], "KC_ENT")
    steer_queued = b.action("Steer Queued (Ctrl+Enter)", ["KC_LCTL"], "KC_ENT")
    send_bg = b.action("Send Background (Cmd+Opt+Enter)", ["KC_LGUI", "KC_LALT"], "KC_ENT")
    thread_undo = b.action("Thread Undo (Cmd+Z)", ["KC_LGUI"], "KC_Z")
    new_thread = b.action("New Thread (Cmd+N)", ["KC_LGUI"], "KC_N")
    new_local = b.action("New Local Thread (Cmd+Shift+N)", ["KC_LGUI", "KC_LSFT"], "KC_N")
    new_no_proj = b.action("New Scratch Thread (Cmd+Opt+N)", ["KC_LGUI", "KC_LALT"], "KC_N")
    cmd_palette = b.action("Command Palette (Cmd+K)", ["KC_LGUI"], "KC_K")
    model_picker = b.action("Model Picker (Cmd+Shift+M)", ["KC_LGUI", "KC_LSFT"], "KC_M")
    mode_toggle = b.action("Mode Toggle (Cmd+Shift+A)", ["KC_LGUI", "KC_LSFT"], "KC_A")
    diff_toggle = b.action("Diff Toggle (Cmd+D)", ["KC_LGUI"], "KC_D")
    term_toggle = b.action("Terminal Toggle (Cmd+J)", ["KC_LGUI"], "KC_J")
    preview_toggle = b.action("Preview Toggle (Cmd+Shift+J)", ["KC_LGUI", "KC_LSFT"], "KC_J")
    settle_thread = b.action("Settle Thread (Cmd+Shift+S)", ["KC_LGUI", "KC_LSFT"], "KC_S")
    pin_thread = b.action("Pin Thread (Cmd+Shift+P)", ["KC_LGUI", "KC_LSFT"], "KC_P")
    usage_open = b.action("Usage Dashboard (Cmd+U)", ["KC_LGUI"], "KC_U")
    effort_up = b.action("Effort Up (Ctrl+Shift+.)", ["KC_LCTL", "KC_LSFT"], "KC_DOT")
    effort_down = b.action("Effort Down (Ctrl+Shift+,)", ["KC_LCTL", "KC_LSFT"], "KC_COMM")
    thread_next = b.action("Recent Thread Next (Ctrl+Tab)", ["KC_LCTL"], "KC_TAB")
    thread_prev = b.action("Recent Thread Prev (Ctrl+Shift+Tab)", ["KC_LCTL", "KC_LSFT"], "KC_TAB")
    worktree = b.action("Worktree (Cmd+Shift+X)", ["KC_LGUI", "KC_LSFT"], "KC_X")
    branch = b.action("Branch (Cmd+Shift+G)", ["KC_LGUI", "KC_LSFT"], "KC_G")
    copy_pr = b.action("Copy PR # (Cmd+Shift+K)", ["KC_LGUI", "KC_LSFT"], "KC_K")
    copy_ref = b.action("Copy Thread Ref (Cmd+Shift+C)", ["KC_LGUI", "KC_LSFT"], "KC_C")
    file_picker = b.action("File Picker (Cmd+P)", ["KC_LGUI"], "KC_P")
    stash_prompt = b.action("Stash Prompt (Cmd+S)", ["KC_LGUI"], "KC_S")
    screenshot_clip = b.action("Screenshot to Clipboard", ["KC_LGUI", "KC_LCTL", "KC_LSFT"], "KC_4")

    # --- Rex Terminal Actions ---
    rex_split_r = b.action("Rex Split Right (Cmd+D)", ["KC_LGUI"], "KC_D")
    rex_split_d = b.action("Rex Split Down (Cmd+Shift+D)", ["KC_LGUI", "KC_LSFT"], "KC_D")
    rex_zoom = b.action("Rex Zoom Pane (Cmd+Shift+Enter)", ["KC_LGUI", "KC_LSFT"], "KC_ENT")
    rex_new_tab = b.action("New Tab (Cmd+T)", ["KC_LGUI"], "KC_T")
    rex_close = b.action("Close Pane/Tab (Cmd+W)", ["KC_LGUI"], "KC_W")
    rex_clear = b.action("Clear Terminal (Cmd+K)", ["KC_LGUI"], "KC_K")
    rex_ctrl_c = b.action("Interrupt (Ctrl+C)", ["KC_LCTL"], "KC_C")
    rex_tab_next = b.action("Next Tab (Cmd+Shift+])", ["KC_LGUI", "KC_LSFT"], "KC_RBRC")
    rex_tab_prev = b.action("Prev Tab (Cmd+Shift+[)", ["KC_LGUI", "KC_LSFT"], "KC_LBRC")
    copy_cmd = b.action("Copy (Cmd+C)", ["KC_LGUI"], "KC_C")
    paste_cmd = b.action("Paste (Cmd+V)", ["KC_LGUI"], "KC_V")

    # --- Browser PR Actions ---
    br_reopen = b.action("Reopen Tab (Cmd+Shift+T)", ["KC_LGUI", "KC_LSFT"], "KC_T")
    br_reload = b.action("Reload (Cmd+R)", ["KC_LGUI"], "KC_R")
    br_devtools = b.action("DevTools (Cmd+Opt+I)", ["KC_LGUI", "KC_LALT"], "KC_I")
    br_url = b.action("Focus URL (Cmd+L)", ["KC_LGUI"], "KC_L")
    br_find = b.action("Find (Cmd+F)", ["KC_LGUI"], "KC_F")
    br_back = b.action("Back (Cmd+[)", ["KC_LGUI"], "KC_LBRC")
    br_fwd = b.action("Forward (Cmd+])", ["KC_LGUI"], "KC_RBRC")

    # --- Multi-Actions ---
    ma_yeet = b.multiaction("Yeet: Send+Next / Hold Steer / 2x BG", tap=send_next, hold=steer_queued, double_tap=send_bg)
    ma_nomstk = b.multiaction("No Mstk: Stop / Hold Undo", tap="KC_ESC", hold=thread_undo)
    ma_compose = b.multiaction("Compose: New / Hold Local / 2x Scratch", tap=new_thread, hold=new_local, double_tap=new_no_proj)
    ma_grid = b.multiaction("Grid: Cmd Palette / Hold CheatSheet", tap=cmd_palette, hold="KI_CS_TOGGLE")
    ma_settle = b.multiaction("Settle / Hold Pin", tap=settle_thread, hold=pin_thread)
    ma_copy = b.multiaction("Copy PR# / Hold Ref", tap=copy_pr, hold=copy_ref)
    ma_files = b.multiaction("File Picker / Hold Stash", tap=file_picker, hold=stash_prompt)
    ma_l1_sw = b.multiaction("Layer: L2 / 2x L3", tap="KI_LS2", double_tap="KI_LS3")
    ma_l2_sw = b.multiaction("Layer: L1 / 2x L3", tap="KI_LS1", double_tap="KI_LS3")

    # --- Live machine keys (lit and answered by t3_led_bridge.mjs) ---
    deck_next = b.smart_api("Next: who needs me (Live)", "deck.next")
    deck_done = b.smart_api("Done: finished, unread (Live)", "deck.done")
    machine_1 = b.smart_api("Machine 1: this Mac (Live)", "deck.machine.1")
    machine_2 = b.smart_api("Machine 2 (Live)", "deck.machine.2")
    machine_3 = b.smart_api("Machine 3 (Live)", "deck.machine.3")
    machine_4 = b.smart_api("Machine 4 (Live)", "deck.machine.4")
    deck_pile = b.smart_api("The pile", "deck.pile")

    # --- Layer 1 Radial: Fast Cockpit Replies ---
    r1_status = b.smart_text("status?", "status? tldr plz")
    r1_yes = b.smart_text("yes", "yes")
    r1_continue = b.smart_text("ok, continue", "ok, continue")
    r1_compact = b.smart_text("/compact", "/compact")
    r1_pr_merged = b.smart_text("PR merged", "PR merged")
    r1_auth_done = b.smart_text("auth done", "auth done")
    r1_lgtm_merge = b.smart_text("LGTM — merge PR", "LGTM — please merge the PR and clean up.")
    r1_codex_rev = b.smart_text("Tag Codex Review", "plz tag codex to review")

    # --- Layer 2 Radial: Skills & Deep Workflows ---
    r2_plan = b.smart_text("/plan", "/plan ")
    r2_grill = b.smart_text("/grill-me", "/grill-me ")
    r2_boost = b.smart_text("/boost", "/boost ")
    r2_learn = b.smart_text("/learn", "/learn ")
    r2_review_skill = b.smart_text("Review Agent Skill", "Use the review-agent skill to audit this diff for bugs, edge cases, and regressions.")
    r2_commit_pr = b.smart_text("Commit, Push & PR", "Commit these changes, push the branch, and open a clean PR.")
    r2_build_fix = b.smart_text("Build, Test & Fix", "Run the build and tests, and fix any failures.")

    # --- Layer 3 App Jumpers ---
    app_t3 = b.smart_app("Focus T3 Code", "T3 Code (Nightly)", "/Applications/T3 Code (Nightly).app")
    app_rex = b.smart_app("Focus Rex", "Rex", "/Applications/Rex.app")
    app_chrome = b.smart_app("Focus Chrome", "Google Chrome", "/Applications/Google Chrome.app")
    app_slack = b.smart_app("Focus Slack", "Slack", "/Applications/Slack.app")
    app_xcode = b.smart_app("Focus Xcode", "Xcode", "/Applications/Xcode.app")
    app_raycast = b.smart_app("Focus Raycast", "Raycast", "/Applications/Raycast.app")
    app_whatsapp = b.smart_app("Focus WhatsApp", "WhatsApp", "/Applications/WhatsApp.app")
    app_telegram = b.smart_app("Focus Telegram", "Telegram", "/Applications/Telegram.app")

    # --- Layer 4 Radial: Rex / CLI / Git ---
    r4_gs = b.smart_text("git status", "git status")
    r4_gd = b.smart_text("git diff --stat", "git diff --stat")
    r4_gp = b.smart_text("git push", "git push")
    r4_rexls = b.smart_text("rex ls", "rex ls")
    r4_clr = b.smart_text("/clear", "/clear")
    r4_cmp = b.smart_text("/compact", "/compact")
    r4_usg = b.smart_text("/usage", "/usage")

    # --- Layer 5 Radial: Browser PR Review ---
    r5_lgtm = b.smart_text("LGTM", "LGTM — approved!")
    r5_merged = b.smart_text("PR merged", "PR merged")
    r5_codex = b.smart_text("@codex review", "@codex review")
    r5_fix = b.smart_text("Address comments", "Please address the review comments.")
    r5_rebase = b.smart_text("Rebase main", "Please rebase on latest main.")
    r5_ci = b.smart_text("Check CI", "CI failed — please inspect logs and fix.")
    r5_ship = b.smart_text("Ready to merge", "Looks good, ready to merge.")

    ma_back_t3 = b.multiaction("Back to T3 / Hold L1", tap=app_t3, hold="KI_LS1")

    layers = [
        # Layer 1: Cyan — Agent Deck (auto-linked to T3 Code)
        b.layer(
            0, "Agent Deck", "#00D4FF",
            grid=[
                [deck_next, deck_done],
                [machine_1, machine_2, machine_3, machine_4],
                [ma_nomstk, ma_yeet, deck_pile, ma_compose],
                ["KC_NONE", ma_mic, "KI_LS2"],
            ],
            encoder=[effort_up, effort_down, usage_open],
            joystick=radial_sectors([
                r1_status, r1_yes, r1_compact, r1_pr_merged,
                r1_auth_done, r1_continue, r1_codex_rev,
            ]),
            linked_app_id=1,
        ),
        # Layer 2: Purple — Cockpit & Git
        b.layer(
            1, "Cockpit & Git", "#A855F7",
            grid=[
                [model_picker, mode_toggle],
                [diff_toggle, worktree, branch, ma_settle],
                [term_toggle, preview_toggle, ma_copy, ma_files],
                ["KC_NONE", ma_mic, "KI_LS3"],
            ],
            encoder=[thread_next, thread_prev, settle_thread],
            joystick=radial_sectors([
                r2_plan, r2_grill, r2_boost, r2_learn,
                r2_review_skill, r2_commit_pr, r2_build_fix,
            ]),
        ),
        # Layer 3: Amber — Founder & Apps
        b.layer(
            2, "Founder & Apps", "#F59E0B",
            grid=[
                [app_t3, app_rex],
                [app_chrome, app_whatsapp, app_telegram, app_xcode],
                [app_slack, app_raycast, "KI_CS_TOGGLE", screenshot_clip],
                ["KC_NONE", ma_mic, "KI_LS4"],
            ],
            encoder=["KC_VOLU", "KC_VOLD", "KC_MPLY"],
            joystick=radial_sectors([
                r1_status, r1_continue, r1_compact, r1_pr_merged,
                r1_auth_done, r1_lgtm_merge, r1_codex_rev,
            ]),
        ),
        # Layer 4: Green — Rex Terminal (auto-linked to Rex)
        b.layer(
            3, "Rex Terminal", "#10B981",
            grid=[
                [rex_split_r, rex_split_d],
                [copy_cmd, paste_cmd, rex_zoom, rex_close],
                [rex_ctrl_c, "KC_ENT", rex_clear, rex_new_tab],
                ["KC_NONE", ma_mic, "KI_LS5"],
            ],
            encoder=[rex_tab_next, rex_tab_prev, rex_new_tab],
            joystick=radial_sectors([
                r4_gs, r4_gd, r4_gp, r4_rexls,
                r4_clr, r4_cmp, r4_usg,
            ]),
            linked_app_id=2,
        ),
        # Layer 5: Rose/Pink — Browser PR (auto-linked to Google Chrome)
        b.layer(
            4, "Browser PR", "#F43F5E",
            grid=[
                [br_back, br_fwd],
                [br_url, copy_cmd, br_reopen, br_devtools],
                [rex_close, br_reload, br_find, rex_new_tab],
                ["KC_NONE", ma_mic, "KI_LS1"],
            ],
            encoder=[thread_next, thread_prev, br_reload],
            joystick=radial_sectors([
                r5_lgtm, r5_merged, r5_codex, r5_fix,
                r5_rebase, r5_ci, r5_ship,
            ]),
            linked_app_id=3,
        ),
    ]

    profile_storage = {"id": 0, "name": "Matrixy", "layers": layers}

    # Also write standalone export JSON
    export_layers = []
    for l in layers:
        el = copy.deepcopy(l)
        km = el["layout"].pop("keymap")
        enc = el["layout"].pop("encoders")
        el["layout"]["base"] = [[ki(k) for k in row] for row in km]
        el["layout"]["encoders"] = [[ki(k) for k in enc[0]]]
        el.pop("linkedAppId", None)
        export_layers.append(el)

    export_payload = {
        "keyboard": "creator_micro_v2_pro",
        "profile": {"id": 0, "name": "Matrixy", "layers": export_layers},
        "actions": b.actions,
        "multiactions": b.multiactions,
        "smartActions": b.smart_actions,
        "actionGroups": [{"id": 0, "name": "Matrixy", "actionIds": [a["id"] for a in b.actions]}],
        "multiactionGroups": [{"id": 0, "name": "Matrixy", "actionIds": [m["id"] for m in b.multiactions]}],
        "smartActionGroups": [{"id": 0, "name": "Matrixy", "actionIds": [s["id"] for s in b.smart_actions]}],
    }
    out_path = OUT_DIR / "Matrixy-profile.json"
    out_path.write_text(json.dumps(export_payload, indent=2) + "\n")
    print(f"Exported {out_path} (5 layers, {len(b.actions)} actions, {len(b.multiactions)} multiactions, {len(b.smart_actions)} smartActions)")

    return b, linked_apps, profile_storage


def install_into_input_app(b: Builder, linked_apps: list[dict], profile_storage: dict):
    subprocess.run(["osascript", "-e", 'quit app "input"'], check=False)
    for _ in range(20):
        res = subprocess.run(["pgrep", "-f", "/Applications/input.app/Contents/MacOS/input"], capture_output=True)
        if res.returncode != 0:
            break
        time.sleep(0.25)

    ts = datetime.now().strftime("%Y%m%d-%H%M%S")
    bak = BACKUP_DIR / f"input_storage.{ts}.json"
    shutil.copy2(INPUT_STORAGE, bak)
    print(f"Backed up live storage -> {bak}")

    storage = json.loads(INPUT_STORAGE.read_text())
    for col in storage["collections"]:
        if col["name"] == "devices":
            dev = col["data"][0]
            # Single clean profile: Matrixy as Profile 0!
            dev["profiles"] = [profile_storage]
            dev["activeProfileId"] = 0
            dev["actions"] = b.actions
            dev["multiactions"] = b.multiactions
            dev["smartActions"] = b.smart_actions
            dev["actionGroups"] = [{"id": 0, "name": "Matrixy", "actionIds": [a["id"] for a in b.actions]}]
            dev["multiactionGroups"] = [{"id": 0, "name": "Matrixy", "actionIds": [m["id"] for m in b.multiactions]}]
            dev["smartActionGroups"] = [{"id": 0, "name": "Matrixy", "actionIds": [s["id"] for s in b.smart_actions]}]
            dev["linkedApps"] = linked_apps
            if "meta" in dev:
                dev["meta"]["revision"] = dev["meta"].get("revision", 1) + 1
                dev["meta"]["updated"] = int(time.time() * 1000)

    INPUT_STORAGE.write_text(json.dumps(storage))
    print(f"Installed single profile 'Matrixy' (5 layers, 4 linkedApps) into {INPUT_STORAGE}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--install", action="store_true")
    args = parser.parse_args()
    b, linked_apps, profile_storage = build_matrixy()
    if args.install:
        install_into_input_app(b, linked_apps, profile_storage)


if __name__ == "__main__":
    main()
