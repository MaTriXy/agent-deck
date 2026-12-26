<h1 align="center">Agent Deck</h1>

<p align="center"><strong>Turn your macro pad into a live AI Agent Cockpit — now available for free</strong></p>

<p align="center">
  <a href="https://matrixy.github.io/agent-deck/"><strong>Try the interactive showcase</strong></a> ·
  <a href="./docs/launch-article.md">Read the full story</a> ·
  <a href="#quickstart">Set up the hardware</a>
</p>

```bash
npx skills add MaTriXy/agent-deck
```

[![Watch the 41s launch film with sound](docs/media/agent-deck-preview.gif)](https://matrixy.github.io/agent-deck/#video)

<p align="center"><a href="https://matrixy.github.io/agent-deck/#video">▶ Watch full 1080p launch film with sound · 41 seconds</a> · <a href="docs/media/agent-deck-launch.mp4">Download MP4</a></p>

## A traffic light for every machine

**Where a key sits says which machine it is. Its color says what is going on there.**

| Key | Lights up for | One tap |
| --- | --- | --- |
| Top left · **Next** | Anyone who needs you, on any machine | Opens whoever has waited longest |
| Top right · **Done** | Finished work you haven't read | Opens the newest |
| Row of four · **Machines 1 to 4** | That machine's most urgent thread | Opens it. Tap again for the next one |

| 🔴 Red, pulsing | 🟠 Amber | 🟢 Green | ⚪ Dim white | ⚫ Dark |
| :---: | :---: | :---: | :---: | :---: |
| Needs you | Working | Finished, unread | Quiet | Not connected |

**This computer's lights work with any T3 Code.** Lights for other machines, and opening threads with a tap, need [the T3 Code screen in this repo](./t3-screen/README.md), an unofficial add-on you build yourself. It sends the bridge lights and counts, never titles.

<table>
  <tr>
    <td width="37%" align="center" valign="top">
      <img src="docs/media/hardware-cyan-glow.jpg" alt="Wireless Work Louder Creator Micro 2 glowing cyan on a desk" width="100%"><br>
      <strong>All 12 caps</strong> on the wireless deck
    </td>
    <td width="63%" align="center" valign="top">
      <img src="docs/media/live-tester-dashboard.png" alt="Live tester showing the deck, layer controls and joystick radial menu" width="100%"><br>
      <strong>Live tester</strong> · Check each key and radial shortcut
    </td>
  </tr>
</table>

The bridge drives per-key RGB through Work Louder’s official local **InputKit WebSocket** at `ws://127.0.0.1:19147/input`.

| Control | One tap | Double tap |
| --- | --- | --- |
| **2u Mic** · all layers | Handy dictation `⌘'` (or hold) | T3 Raw Audio `⌘⇧D` |
| **Bottom-right key** | Zero-lag layer cycle · 1 → 2 → 3 → 4 → 5 → 1 | — |

## One profile, five layers

| ![Work Louder Input showing the single Matrixy profile](docs/media/input-app-matrixy.png) | [![Agent Deck interactive showcase](docs/media/showcase-hero.png)](https://matrixy.github.io/agent-deck/) |
| :---: | :---: |
| **Matrixy** · One profile in Work Louder Input | **[Try the deck](https://matrixy.github.io/agent-deck/)** · Explore without hardware |

| Layer | What’s under your fingers |
| --- | --- |
| 1 · Cyan · **Agent Deck** | See every machine, jump to who needs you, dial effort, send frequent replies |
| 2 · Purple · **Cockpit & Git** | Switch models, inspect diffs, manage worktrees |
| 3 · Amber · **Founder & Apps** | Launch apps, take screenshots, adjust volume |
| 4 · Emerald · **Rex Terminal** | Split panes, clear the terminal, dial through tabs |
| 5 · Rose · **Browser PR** | Navigate Chrome, open DevTools, review GitHub PRs |

**AppSense** automatically selects the matching layer for T3 Code, Rex, and Chrome.

## Make it yours

**6,000+ real AI coding sessions** and **90,000+ messages** shaped this layout. Local mining and PII redaction narrowed them to **28,000+ clean prompts** before any model saw a summary.

Install the [skill](./skills/agent-deck/SKILL.md) with the command above. Use Gemini, Claude, Codex, DeepSeek, or any harness to ask for your own layout.

> Use Agent Deck to find my most frequent replies and commands. Show me a keymap and a physical Keycap Coach guide before installing anything.

**Change a key later by asking for it.** The [edit-deck skill](./skills/edit-deck/SKILL.md) comes with the same install command. The whole pad is one file, [`layout.json`](./layout.json), so you can also edit it yourself.

> Make the bottom-left key on layer 3 open Linear, and change the "yes" on the joystick to "yes, go ahead".

## Quickstart

For the **Creator Micro 2 Pro** on macOS, connect the pad and open Work Louder Input and T3 Code. Run these commands from the cloned repo with Python 3 and Node.js 24.

1. **Install the Matrixy profile.** The installer backs up Input storage, then **replaces every profile on the pad**. If yours holds anything else, it lists it and stops; add `--replace` to go ahead. Omit `--install` to check `layout.json` and export only.

   ```bash
   python3 build_profiles.py --install
   ```

2. **Sync the deck.** Reopen Input and nudge brightness by 1% to write the profile. Follow the [physical Keycap Coach](./keycap-guide.html) to place the caps.

3. **Start the RGB bridge.** Click **Allow** in Input, then open the [local tester](http://127.0.0.1:4192) and tap a lit key.

   ```bash
   node t3_led_bridge.mjs
   ```

4. **Optional: light every machine.** Build [the T3 Code screen](./t3-screen/README.md).

## Repo map

| Area | Files |
| --- | --- |
| Personalization | [Your layout](./layout.json) · [Design skill](./skills/agent-deck/SKILL.md) · [Edit skill](./skills/edit-deck/SKILL.md) · [Local session miner](./skills/agent-deck/scripts/mine_sessions.py) |
| Hardware | [Profile builder](./build_profiles.py) · [Matrixy JSON](./exports/Matrixy-profile.json) |
| Live controls | [T3 LED bridge](./t3_led_bridge.mjs) · [Light rules](./deck_state.mjs) · [Tester](./dashboard.html) |
| T3 Code | [Unofficial screen](./t3-screen/README.md): the pile, summary strip, machine colors, pad link |
| Visual guides | [Keycap Coach](./keycap-guide.html) · [Layer cheat sheet](./cheat-sheet.html) · [Showcase](./docs/index.html) |

---

<p align="center">
  <strong>Built by <a href="https://github.com/MaTriXy">MaTriXy</a></strong> ·
  <a href="https://x.com/elkriefy">@elkriefy on X</a> ·
  <a href="./LICENSE">MIT License</a><br>
  #AgentDeck #WorkLouder #BuildInPublic
</p>
