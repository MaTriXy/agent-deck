---
name: edit-deck
description: Change what a key, the dial or the joystick does on an Agent Deck macro pad (Work Louder Creator Micro 2 Pro), including shortcuts, saved phrases, apps, layers, colors, machine lights and which physical keycap goes where. Use when someone says things like "make this key open Slack", "change the joystick phrase", "swap these two keys", "add a layer" or "I moved my keycaps".
---

# Change the deck

Everything on the pad comes from `layout.json` in the person's `agent-deck` checkout. Work there. If you can't find the checkout, look for a folder with both `layout.json` and `build_profiles.py`, usually `~/Dev/agent-deck`. If there is none, clone `https://github.com/MaTriXy/agent-deck`. Never edit `exports/`, `docs/layers.js` or Input's own storage by hand: they are generated.

## Steps

1. **Look first.** `python3 build_profiles.py --show 1` prints a layer: each position, its keycap, its action and what it does.
2. **Edit `layout.json`.** Change only what was asked. When the key someone wants is already taken, say what they lose, and offer a free spot.
3. **Check it.** `python3 build_profiles.py` names every mistake and the place to fix it. Run `python3 -m unittest build_profiles_test` if you changed the script itself.
4. **Install it.** `python3 build_profiles.py --install` backs up, quits Input, installs and opens Input again.
   - If it stops because keys were changed in Input, those are the person's own edits. Copy them into `layout.json` first. Use `--replace` only when nothing listed should be kept, or the person says so.
5. **Hand over the last step.** Ask the person to move the brightness by 1% in Input, which writes the layout to the pad. You can't do this for them. Then have them press the changed key.

To undo, quit Input, copy the newest `backups/input_storage.*.json` over `~/Library/Application Support/input/input_storage.json`, and open Input.

## layout.json

`layers` says what sits where. `keys` has four rows, as on the pad, without the dial, the joystick and the logo:

| Row | Positions |
| --- | --- |
| 1 | 2 keys, between the dial and the joystick |
| 2 | 4 keys |
| 3 | 4 keys |
| 4 | the wide key, then the bottom-right key |

`dial` has `right`, `left` and `press`. `joystick` has 7 picks, clockwise from bottom-left; straight down always cancels. `app` makes a layer switch on when that app is in front.

`actions` says what a name does. Each has a `label` and exactly one of these:

| Field | What it does | Example |
| --- | --- | --- |
| `press` | Presses a shortcut | `"cmd+shift+k"` |
| `type` | Types a phrase. It doesn't press Enter. | `"ok, continue"` |
| `open` | Opens an app | `"/Applications/Slack.app"` |
| `tap` | Different things for `tap`, `hold` and `double` (all but `tap` optional) | `"send-next"` |
| `light` | A key the bridge lights or answers | `"deck.machine.2"` |

Modifiers are `cmd`, `shift`, `ctrl` and `alt`. These work anywhere without an action: `none`, `enter`, `esc`, `volume up`, `volume down`, `mute`, `play`, `next track`, `previous track`, `cheat sheet`, `layer 1` to `layer 6`. The optional `show` is the text on the cheat sheet: name, then hint.

To make a key open Slack, add the action and put its name in the row:

```json
"slack": {"label": "Focus Slack", "open": "/Applications/Slack.app"}
```

## Rules worth keeping

- Keep the bottom-right key a plain `layer N` that goes round all layers, or people get stuck on one. A `tap` action there adds a delay.
- Keep a row's meaning the same on every layer: stop or close, then go, then find, then new. The hand learns the place.
- Check a new shortcut against the person's own bindings in `~/.t3/userdata/keybindings.json`, when it exists.
- Ask before a key types something that can't be taken back, such as "merge it".
- `caps` names the physical keycap at each position. It only changes the guides. Clear caps belong on keys that light up. For caps, work from what the person has: ask for a photo, and match by icon rather than by exact words.

## Lights

Only `light` keys show live colors, and only on the first layer. The colors are in `deck_state.mjs`. After changing it or `t3_led_bridge.mjs`, run `node --test` and restart the bridge.

Which computer each machine key stands for is set in `t3-screen/settings.ts`, in order. After changing that, run `node t3-screen/build.mjs`.
