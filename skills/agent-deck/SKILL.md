---
name: agent-deck
description: Harness-agnostic skill for ANY AI agent/model (Gemini, Claude, Codex, DeepSeek, etc.) to mine a user's real coding sessions across all providers, design a personalized Work Louder Creator Micro 2 Pro layout, recommend exact physical keycap placements, install & live-sync per-key RGB agent LEDs, and optionally generate a shareable build card.
---

# Creator Micro 2 Power Deck Skill

To change a deck that already exists, use the `edit-deck` skill instead.

Use this skill on **any harness or model** (T3 Code, Claude Code, Codex, Gemini/Antigravity, DeepSeek, Cursor, OpenCode, etc.) when a user wants to turn a **Work Louder Creator Micro 2 (or Pro)** into a data-driven AI engineering deck tailored to their real daily workflow.

Users may interact via **text, voice dictation, raw audio, or photos** of their physical keyboard and keycap tray.

---

## Phase 1: Deterministic Multi-Provider Session Mining (Never Guess!)

Always run the bundled read-only mining script first so every key, dial, and radial slot is backed by real telemetry across **all** of the user's installed providers (T3 Code, Claude Code, Codex, Gemini, OpenCode, etc.):

```bash
python3 skills/agent-deck/scripts/mine_sessions.py
```

If the user also has archived backups (e.g. an external drive or old folders), pass `--extra-dir` (repeatable):

```bash
python3 skills/agent-deck/scripts/mine_sessions.py --extra-dir "/path/to/archive"
```

Also inspect `~/.t3/userdata/keybindings.json` (if present) so every shortcut matches the user's actual keybindings (e.g. effort scaling `ctrl+shift+.` / `,`, dictation, recent thread cycling, worktrees, diffs, terminal, preview).

Present a concise summary of:
1. Total prompts mined per provider
2. Top repeated short replies (Layer 1 Joystick Radial candidates)
3. Top slash commands & installed skills (Layer 2 Joystick Radial candidates)
4. Primary companion apps detected (e.g. T3 Code, Rex/Ghostty, Chrome/Brave, Xcode, Slack, Handy/Superwhisper dictation)

---

## Phase 2: Design a Single Clean Profile with Cross-Layer Consistency

Build **1 clean profile** (Profile 0, named after the user) with up to **5–6 AppSense-linked layers** and unmistakable RGB colors (e.g. Cyan, Purple, Amber, Green, Rose/Pink):
- **Layer 1 (Agent Deck — auto-linked to primary AI app, e.g. T3 Code)**:
  - Top 2 rows (6 frosted keys): `API` Smart Actions `deck.next`, `deck.done` and `deck.machine.1`..`4`. Position says which machine, color says its state (red needs you, amber working, green finished, dim quiet, dark not connected).
  - Row 2 (4 black command keys): Stop/Undo, Send+Next/Steer, The pile (`deck.pile`) or Cmd Palette, New Thread.
  - Row 3: `2u Mic` (dual-mode dictation if user uses both text dictation like Handy and raw audio!) + direct 1-tap `KI_LS2` layer cycle.
  - Dial: Effort `−/+` + Click Usage; Joystick Radial: Top 7 mined micro-replies.
- **Layer 2 (Cockpit & Git)**: Model, Mode, Diff, Worktree, Branch, Settle/Pin, Terminal, Preview, Copy PR#, Files; Dial = Recent Threads; Joystick Radial = Top 7 skills (`/plan`, `/grill-me`, `/boost`, `/learn`, review skill, Commit/PR, Build/Test).
- **Layer 3 (Founder & Apps)**: 1-tap `APP_STEP` focusers for their top daily apps + Screenshot + CheatSheet; Dial = Volume/Media.
- **Layer 4 (Terminal — auto-linked to Rex / Ghostty / iTerm)**: Splits, Copy/Paste, Zoom, Close, `Ctrl+C`, `Enter`, Clear, New Tab; Dial = Tabs; Radial = Git & CLI commands.
- **Layer 5 (Browser PR — auto-linked to Chrome / Brave / Arc)**: Back/Fwd, URL, Copy, Reopen, DevTools, Close/Reload/Find/New Tab; Dial = Tabs; Radial = PR review replies.

### Critical Hardware Rules
1. **Zero-Lag Layer Cycling**: Put direct `KI_LS2 → KI_LS3 → KI_LS4 → KI_LS5 → KI_LS1` on the bottom-right key — avoid Multi-Action tapping-term lag on the layer switcher.
2. **Layout-Safe Text Macros**: Use Work Louder `TEXT_STEP` Smart Actions (clipboard paste + restore) so non-English macOS input sources never garble macros.
3. **Cross-Layer Keycap Semantics**: Keep each physical row's role consistent across all layers (e.g. `R2C0` = Stop/Interrupt/Close, `R2C1` = Send/Execute/Reload, `R2C2` = Palette/Clear/Find, `R2C3` = New/Create/Capture).

---

## Phase 3: Physical Keycap Placement Recommendation

Ask the user to share a photo (or description) of their physical **Work Louder keycap tray** (e.g. MX Agent / MX Icon set). Based on their chosen layers:
1. Recommend **exact physical keycaps** for every position (`R0C1`–`R3C3`), ensuring:
   - The **6 Frosted RGB caps** sit on the top 2 rows (aligned the same direction) for live per-agent LEDs.
   - The **4 Black command caps** on Row 2 visually match their cross-layer semantic roles.
   - The **2u Mic** stays anchored on Row 3 middle across all layers.
   - The **7th Frosted cap** (or a cycle-arrows icon cap) sits on Row 3 right (`R3C3`) as the active-layer color indicator.
2. Put their caps under `caps` in `layout.json`, which feeds the cheat sheet and the tester, and update `keycap-guide.html`.

---

## Phase 4: Generate, Install, & Run Live RGB Bridge

1. Put the user's personalized layout in `layout.json` (the `edit-deck` skill explains the file) and run:
   ```bash
   python3 build_profiles.py            # names any mistake
   python3 build_profiles.py --install  # stops if it would erase something on the pad
   ```
2. Ask the user to open **Work Louder Input** and make one tiny UI nudge (e.g. brightness `90% → 91%`) to trigger `fs.writebin` sync to the hardware.
3. Start the live RGB LED bridge + real-time web showcase (`http://127.0.0.1:4192`):
   ```bash
   node t3_led_bridge.mjs
   ```
   The user clicks **Allow** once in Input's official authorization popup (`T3 Code LED Bridge`). Optionally install a macOS `launchd` LaunchAgent for auto-start on login.

---

## Phase 5: Optional Opt-In Community Share (Strictly Recommended, Never Forced)

Once the user has tested their layout and snapped a photo of their board, **optionally** ask if they would like a ready-to-post social summary (e.g. for X/Twitter) sharing their mined stats, custom layers, and keycap placement:
- **Always opt-in**: Never auto-post or require sharing.
- If they opt in, generate a concise, authentic post highlighting their setup (mined stats, layers, keycap layout) with suggested hashtags (`#AgentDeck #WorkLouder #BuildInPublic`) and (with their permission) credit the open-source skill repo and `@elkriefy` on X.
