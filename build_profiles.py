#!/usr/bin/env python3
"""
Builds the Creator Micro 2 Pro profile described in layout.json.

  python3 build_profiles.py              check layout.json, then write exports/ and docs/layers.js
  python3 build_profiles.py --show 1     print a layer
  python3 build_profiles.py --install    also put it in Work Louder Input, after a backup

The install replaces every profile on the pad. It stops when a layout it did not install is there,
or when keys were changed in Input since, and lists the changes. --replace goes ahead anyway.
"""
import argparse
import copy
import json
import re
import shutil
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
LAYOUT = BASE_DIR / "layout.json"
OUT_DIR = BASE_DIR / "exports"
LAYERS_JS = BASE_DIR / "docs" / "layers.js"
BACKUP_DIR = BASE_DIR / "backups"
LAST_INSTALL = BACKUP_DIR / "last-install.json"
INPUT_STORAGE = Path.home() / "Library/Application Support/input/input_storage.json"
INPUT_APP = "/Applications/input.app"

RELEASE, PRESS, CLICK = 0, 1, 2
ROWS = [2, 4, 4, 2]
POSITIONS = [["R0C1", "R0C2"], ["R1C0", "R1C1", "R1C2", "R1C3"], ["R2C0", "R2C1", "R2C2", "R2C3"], ["R3C1", "R3C3"]]
KINDS = ("press", "tap", "type", "open", "light")
MODIFIERS = {"cmd": "KC_LGUI", "shift": "KC_LSFT", "ctrl": "KC_LCTL", "alt": "KC_LALT"}
SYMBOLS = {"cmd": "⌘", "shift": "⇧", "ctrl": "⌃", "alt": "⌥"}
KEYS = {
    "enter": "KC_ENT", "tab": "KC_TAB", "esc": "KC_ESC", "space": "KC_SPC", "backspace": "KC_BSPC",
    "delete": "KC_DEL", "up": "KC_UP", "down": "KC_DOWN", "left": "KC_LEFT", "right": "KC_RGHT",
    "home": "KC_HOME", "end": "KC_END", "page up": "KC_PGUP", "page down": "KC_PGDN",
    "'": "KC_QUOT", ".": "KC_DOT", ",": "KC_COMM", "[": "KC_LBRC", "]": "KC_RBRC", ";": "KC_SCLN",
    "/": "KC_SLSH", "\\": "KC_BSLS", "-": "KC_MINS", "=": "KC_EQL", "`": "KC_GRV",
    **{c: f"KC_{c.upper()}" for c in "abcdefghijklmnopqrstuvwxyz0123456789"},
    **{f"f{n}": f"KC_F{n}" for n in range(1, 21)},
}
# Usable in place of an action's name.
BUILT_IN = {
    "none": "KC_NONE", "enter": "KC_ENT", "esc": "KC_ESC",
    "volume up": "KC_VOLU", "volume down": "KC_VOLD", "mute": "KC_MUTE",
    "play": "KC_MPLY", "next track": "KC_MNXT", "previous track": "KC_MPRV",
    "cheat sheet": "KI_CS_TOGGLE",
    **{f"layer {n}": f"KI_LS{n}" for n in range(1, 7)},
}


class LayoutError(Exception):
    pass


def ki(keycode: str = "KC_NONE", delay: int = 0, action_type: int = PRESS) -> dict:
    return {"keycode": keycode, "delay": delay, "actionType": action_type}


def split_shortcut(name: str, shortcut: str) -> tuple[list[str], str]:
    *mods, key = shortcut.lower().split("+")
    wrong = [m for m in mods if m not in MODIFIERS] + ([key] if key not in KEYS else [])
    if wrong:
        raise LayoutError(f'"{name}": "{shortcut}" has an unknown key: {", ".join(wrong) or "+"}. '
                          f'Write it like "cmd+shift+k"; modifiers are {", ".join(MODIFIERS)}.')
    return mods, key


def combo_inputs(name: str, shortcut: str) -> list[dict]:
    mods, key = split_shortcut(name, shortcut)
    codes = [MODIFIERS[m] for m in mods]
    return [*(ki(m) for m in codes), ki(KEYS[key], 10, CLICK), *(ki(m, 0, RELEASE) for m in reversed(codes))]


def radial_sectors(keys: list[str]) -> dict:
    sectors = [{"k": "KI_X", "a1": 0.1875, "a2": 0.3125}]  # Bottom: cancel
    # Then clockwise from bottom-left. The seventh ends where the cancel sector starts.
    for index, key in enumerate(keys):
        start = 0.3125 + index * 0.125
        sectors.append({"k": key, "a1": start % 1, "a2": (start + 0.125) % 1})
    return {"type": "RADIAL", "sectors": sectors}


def make_lights(color: str) -> dict:
    rgb = int(color.lstrip("#"), 16)
    return {
        part: {"effect": "solid", "brightness": brightness, "speed": 0.5, "magic": 1, "color": rgb}
        for part, brightness in (("backlight", 0.9), ("underglow", 0.85))
    }


def check(layout: dict) -> None:
    """Says everything that is wrong at once, in words that name the place to fix."""
    problems = []
    actions = layout.get("actions", {})
    known = lambda ref: ref in actions or ref in BUILT_IN
    for name, action in actions.items():
        if name in BUILT_IN:
            problems.append(f'Action "{name}" has the name of a built-in key. Rename it.')
        kinds = [k for k in KINDS if k in action]
        if len(kinds) != 1:
            problems.append(f'Action "{name}" needs exactly one of: {", ".join(KINDS)}.')
        if not action.get("label"):
            problems.append(f'Action "{name}" needs a label.')
        if "press" in action:
            try:
                split_shortcut(name, action["press"])
            except LayoutError as err:
                problems.append(str(err))
        for gesture in ("tap", "hold", "double"):
            ref = action.get(gesture)
            if ref is not None and not known(ref):
                problems.append(f'Action "{name}": {gesture} is "{ref}", which does not exist.')
            elif ref in actions and "tap" in actions[ref]:
                problems.append(f'Action "{name}": {gesture} can\'t be "{ref}", which has gestures of its own.')
    # Input drops repeated phrases and renumbers the rest, which shifts later joystick picks.
    seen: dict = {}
    for name, action in actions.items():
        what = (action.get("label"), action.get("type"))
        if "type" in action and seen.setdefault(what, name) != name:
            problems.append(f'Actions "{seen[what]}" and "{name}" are the same phrase. Use one for both.')
    layers = layout.get("layers", [])
    if not 1 <= len(layers) <= 6:
        problems.append("The pad holds 1 to 6 layers.")
    for number, layer in enumerate(layers, 1):
        where = f'Layer {number} ("{layer.get("name")}")'
        if [len(row) for row in layer.get("keys", [])] != ROWS:
            problems.append(f"{where}: keys must be rows of 2, 4, 4 and 2.")
        if len(layer.get("joystick", [])) != 7:
            problems.append(f'{where}: the joystick needs 7 picks. Use "none" for an empty one.')
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", layer.get("color", "")):
            problems.append(f'{where}: color must look like "#00D4FF".')
        dial = layer.get("dial", {})
        used = [*(k for row in layer.get("keys", []) for k in row), *layer.get("joystick", []),
                *(dial.get(turn) for turn in ("right", "left", "press"))]
        for ref in dict.fromkeys(used):
            if not known(ref):
                problems.append(f'{where}: "{ref}" does not exist.')
            elif re.fullmatch(r"layer \d", ref) and int(ref[-1]) > len(layers):
                problems.append(f'{where}: there is no {ref}.')
    if problems:
        raise LayoutError("\n".join(f"- {p}" for p in problems))


def build(layout: dict) -> dict:
    """The profile as Work Louder Input stores it."""
    check(layout)
    codes = dict(BUILT_IN)
    actions, gestures, smart = [], [], []
    for name, action in layout["actions"].items():
        kind = next(k for k in KINDS if k in action)
        into, prefix = {"press": (actions, "KA"), "tap": (gestures, "KM")}.get(kind, (smart, "SA"))
        into.append((name, action))
        codes[name] = f"{prefix}_{len(into)}"

    def entry(number: int, action: dict, **rest) -> dict:
        return {"id": number, "name": action["label"], "color": None, "icon": None, **rest}

    def smart_step(action: dict) -> dict:
        if "type" in action:
            return {"type": "TEXT_STEP", "payload": {"text": action["type"]}}
        if "open" in action:
            return {"type": "APP_STEP", "payload": {"name": Path(action["open"]).stem, "path": action["open"]}}
        return {"type": "API", "payload": {"id": action["light"]}}

    apps = list(dict.fromkeys(layer["app"] for layer in layout["layers"] if "app" in layer))
    layers = []
    for index, layer in enumerate(layout["layers"]):
        dial = layer["dial"]
        rows = [[codes[k] for k in row] for row in layer["keys"]]
        rows[3].insert(0, "KC_NONE")  # The logo, which is not a key.
        item = {
            "id": index,
            "name": layer["name"],
            "color": layer["color"],
            "layout": {
                "keymap": rows,
                "encoders": [[codes[dial[turn]] for turn in ("right", "left", "press")]],
                "joystick": radial_sectors([codes[k] for k in layer["joystick"]]),
            },
            "os": 0,
            "lights": make_lights(layer["color"]),
        }
        if "app" in layer:
            item["linkedAppId"] = apps.index(layer["app"]) + 1
        layers.append(item)

    built = {
        "profiles": [{"id": 0, "name": layout["name"], "layers": layers}],
        "actions": [entry(i, a, keyInputs=combo_inputs(n, a["press"])) for i, (n, a) in enumerate(actions, 1)],
        "multiactions": [
            entry(i, a, tap=ki(codes[a["tap"]]), onHold=ki(codes[a.get("hold", "none")]),
                  doubleTap=ki(codes[a.get("double", "none")]), tapHold=ki(), tappingTerms=200)
            for i, (_, a) in enumerate(gestures, 1)
        ],
        "smartActions": [entry(i, a, **smart_step(a)) for i, (_, a) in enumerate(smart, 1)],
        "linkedApps": [
            {"id": i, "name": Path(a).stem, "process": Path(a).stem, "path": a} for i, a in enumerate(apps, 1)
        ],
    }
    for group, items in (("actionGroups", "actions"), ("multiactionGroups", "multiactions"), ("smartActionGroups", "smartActions")):
        built[group] = [{"id": 0, "name": layout["name"], "actionIds": [x["id"] for x in built[items]]}]
    return built


def export(built: dict) -> dict:
    """The same profile in the shape Input's own import reads."""
    profile = copy.deepcopy(built["profiles"][0])
    for layer in profile["layers"]:
        keymap, encoders = layer["layout"].pop("keymap"), layer["layout"].pop("encoders")
        layer["layout"]["base"] = [[ki(k) for k in row] for row in keymap]
        layer["layout"]["encoders"] = [[ki(k) for k in encoders[0]]]
        layer.pop("linkedAppId", None)
    parts = ("actions", "multiactions", "smartActions", "actionGroups", "multiactionGroups", "smartActionGroups")
    return {"keyboard": "creator_micro_v2_pro", "profile": profile, **{k: built[k] for k in parts}}


def pretty(shortcut: str) -> str:
    *mods, key = shortcut.lower().split("+")
    return "".join(SYMBOLS[m] for m in mods) + {"enter": "↵", "tab": "⇥"}.get(key, key.upper())


def show(layout: dict, ref: str) -> list[str]:
    """A key's name and hint, for the tester page and the cheat sheet."""
    action = layout["actions"].get(ref)
    if action is None:
        return {"none": ["", ""], "cheat sheet": ["CheatSheet", "Toggle"], "enter": ["Enter", "Execute"]}.get(
            ref, [f"→ {ref.title()}", "Switch"] if ref.startswith("layer") else [ref.capitalize(), ""])
    if "show" in action:
        return action["show"]
    plain = re.sub(r"\s*\([^)]*\)$", "", action["label"])
    if "press" in action:
        return [plain, pretty(action["press"])]
    if "tap" in action:
        extra = [f"{word}: {show(layout, action[g])[0]}" for g, word in (("hold", "Hold"), ("double", "2×")) if g in action]
        return [show(layout, action["tap"])[0], " ".join(extra)]
    return [plain, "Focus" if "open" in action else ""]


def page_layers(layout: dict) -> list[dict]:
    pages = []
    for index, layer in enumerate(layout["layers"]):
        keys = []
        for r, row in enumerate(layer["keys"]):
            for c, ref in enumerate(row):
                main, hint = show(layout, ref)
                action = layout["actions"].get(ref, {})
                press = action.get("press") or layout["actions"].get(action.get("tap"), {}).get("press")
                cap = layout["caps"][r][c]
                keys.append({"pos": POSITIONS[r][c], "cap": cap, "clear": cap == "Clear", "main": main, "hint": hint,
                             "press": press or ("esc" if action.get("tap") == "esc" else ref if ref == "enter" else ""),
                             "api": action.get("light", "")})
        dial = layer["dial"]
        pages.append({
            "num": index + 1, "name": layer["name"], "color": layer["color"],
            "app": Path(layer["app"]).stem if "app" in layer else "",
            "dial": dial.get("show") or [show(layout, dial["right"])[0], f'Click: {show(layout, dial["press"])[0]}'],
            "keys": keys,
            "joystick": [{"label": show(layout, ref)[0], "text": layout["actions"].get(ref, {}).get("type", "")}
                         for ref in layer["joystick"]],
        })
    return pages


def print_layer(layout: dict, number: int) -> None:
    page = page_layers(layout)[number - 1]
    source = layout["layers"][number - 1]
    print(f'Layer {number}: {page["name"]}' + (f' (opens with {page["app"]})' if page["app"] else ""))
    for key, ref in zip(page["keys"], (k for row in source["keys"] for k in row)):
        print(f'  {key["pos"]}  {key["cap"]:<12} {ref:<16} {key["main"]}  {key["hint"]}')
    print(f'  Dial  {" · ".join(source["dial"][t] for t in ("left", "right", "press"))}  (left, right, press)')
    for spot, ref in enumerate(source["joystick"], 1):
        print(f"  Joystick {spot}  {ref}")


def resolved(device: dict) -> dict:
    """What every control does, whatever numbers Input gave the actions."""
    tables = {"KA": device["actions"], "KM": device["multiactions"], "SA": device["smartActions"]}
    by_code = {f'{p}_{x["id"]}': x for p, items in tables.items() for x in items}

    def meaning(code: str):
        item = by_code.get(code)
        if item is None:
            return "missing action" if re.match(r"(KA|KM|SA)_", code) else code
        if "keyInputs" in item:
            return "+".join(k["keycode"] for k in item["keyInputs"] if k["actionType"] != RELEASE)
        if "tap" in item:
            return {g: meaning(item[g]["keycode"]) for g in ("tap", "onHold", "doubleTap", "tapHold")}
        return item["payload"]

    found = {}
    for profile in device["profiles"]:
        for number, layer in enumerate(profile["layers"], 1):
            at = lambda spot: f'{profile["name"]}, layer {number} ({layer["name"]}), {spot}'
            parts = layer["layout"]
            for r, row in enumerate(parts["keymap"]):
                for c, code in enumerate(row):
                    found[at(f"key R{r}C{c}")] = meaning(code)
            for encoder in parts.get("encoders", []):
                for turn, code in zip(("right", "left", "press"), encoder):
                    found[at(f"dial {turn}")] = meaning(code)
            for spot, sector in enumerate(parts.get("joystick", {}).get("sectors", [])):
                found[at(f"joystick {spot}")] = meaning(sector["k"])
            found[at("color")] = layer.get("color")
    return found


def changed_in_input(device: dict) -> list[str]:
    now = resolved(device)
    if not LAST_INSTALL.exists():
        names = ", ".join(f'"{p["name"]}"' for p in device["profiles"])
        return [f"This script has not installed anything here yet. On the pad now: {names}."] if names else []
    before = json.loads(LAST_INSTALL.read_text())
    said = lambda value: json.dumps(value, ensure_ascii=False)
    return [f"{spot}: {said(before.get(spot))} -> {said(now.get(spot))}"
            for spot in dict.fromkeys([*before, *now]) if before.get(spot) != now.get(spot)]


def input_running() -> bool:
    return subprocess.run(["pgrep", "-f", f"{INPUT_APP}/Contents/MacOS/input"], capture_output=True).returncode == 0


def install(built: dict, replace: bool) -> None:
    def read():
        storage = json.loads(INPUT_STORAGE.read_text())
        devices = [d for c in storage["collections"] if c["name"] == "devices" for d in c["data"]]
        if len(devices) != 1:
            raise LayoutError(f"Input knows {len(devices)} pads, and this script handles one. Import exports/ by hand in Input.")
        return storage, devices[0]

    if not INPUT_STORAGE.exists():
        raise LayoutError("Open Work Louder Input once with the pad connected, then try again.")
    changes = changed_in_input(read()[1])
    if changes and not replace:
        raise LayoutError("The pad holds things this install would erase:\n" + "\n".join(f"- {c}" for c in changes)
                          + "\nCopy what you want to keep into layout.json, then run it again with --replace.")
    subprocess.run(["osascript", "-e", 'quit app "input"'], check=False)
    for _ in range(40):
        if not input_running():
            break
        time.sleep(0.25)
    else:
        raise LayoutError("Work Louder Input did not quit, so nothing was changed. Quit it yourself and try again.")

    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    backup = BACKUP_DIR / f"input_storage.{datetime.now():%Y%m%d-%H%M%S}.json"
    shutil.copy2(INPUT_STORAGE, backup)
    storage, device = read()
    device.update(built, activeProfileId=0)
    if "meta" in device:
        device["meta"]["revision"] = device["meta"].get("revision", 1) + 1
        device["meta"]["updated"] = int(time.time() * 1000)
    INPUT_STORAGE.write_text(json.dumps(storage))
    LAST_INSTALL.write_text(json.dumps(resolved(device), ensure_ascii=False, indent=1) + "\n")
    subprocess.run(["open", "-a", INPUT_APP], check=False)
    print(f"Installed. The old layout is in {backup}.")
    print("Last step, by hand: in Input, move the brightness by 1%. That writes the layout to the pad.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--show", type=int, metavar="LAYER")
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--replace", action="store_true", help="with --install: erase what else is on the pad")
    args = parser.parse_args()
    try:
        layout = json.loads(LAYOUT.read_text())
        built = build(layout)
        if args.show is not None:
            if not 1 <= args.show <= len(layout["layers"]):
                raise LayoutError(f'There are {len(layout["layers"])} layers.')
            print_layer(layout, args.show)
            return 0
        OUT_DIR.mkdir(exist_ok=True)
        path = OUT_DIR / f'{layout["name"]}-profile.json'
        path.write_text(json.dumps(export(built), indent=2) + "\n")
        LAYERS_JS.write_text("// Made by build_profiles.py from layout.json. Don't edit.\nwindow.DECK_LAYERS = "
                             + json.dumps(page_layers(layout), ensure_ascii=False, indent=1) + ";\n")
        print(f'layout.json is fine: {len(layout["layers"])} layers, {len(layout["actions"])} actions.')
        if args.install:
            install(built, args.replace)
        return 0
    except json.JSONDecodeError as err:
        print(f"layout.json has a typing mistake on line {err.lineno}: {err.msg}", file=sys.stderr)
    except LayoutError as err:
        print(err, file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
