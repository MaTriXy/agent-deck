# Agent Deck — Now Available for Free

*I mined 6,000+ of my own AI coding sessions and 90,000+ messages — locally PII-redacted down to 28,000+ clean prompts — to design a macro pad, then wired its keys to my running agents.*

> **This is the story of version 1.** In version 2 the six clear keys show who needs you on every machine. The [README](../README.md) describes it.

By [MaTriXy](https://github.com/MaTriXy) · [@elkriefy](https://x.com/elkriefy) on X · [GitHub repo](https://github.com/MaTriXy/agent-deck)

![A Creator Micro 2 on a desk, six frosted Agent Keys glowing cyan above a row of black command keys](./media/hardware-cyan-glow.jpg)

*My desk, Layer 1 — wireless, all 12 caps installed, with the top six frosted Agent Keys glowing live.*

I run a lot of coding agents at once. Most of my day goes to checking on them: which one is still thinking, which one finished, and which one has been waiting ten minutes for me to say "yes."

So I got a Work Louder Creator Micro 2 Pro. It has twelve keys, a dial, a joystick, and RGB under everything. Then I hit the usual macro pad problem: what do you put on it?

The usual answer is to guess. You map some shortcuts you think you use, forget half of them, and end up with an expensive volume knob. I already had a better source. Every prompt I'd sent to an agent was sitting on my disk.

**Agent Deck** is what came out of that: a layout built from my own history, a bridge that lights each key with live agent status, and a skill that helps you build your own. It's free, and it's all on GitHub.

## 6,000+ sessions and 90,000+ messages later

I ran a local, PII-redacting miner across **6,400+ AI coding sessions** and **90,000+ messages** on my disk (T3 Code, Claude Code, Codex, and Gemini), distilling them down to **28,141 clean user prompts** — about 18,000 from Claude Code, 9,700 from T3 Code, and the rest from Codex.

| What I typed | Times |
| :--- | ---: |
| `ok`, `yes`, `continue` and friends | 582+ |
| `status?` and variants | 325+ |
| `/usage` | 289 |
| `/compact` | 239 |
| `PR merged` | 117+ |

The same history held **754 worktree threads** and **2,151 subagents**.

I had expected to find clever prompts. What I found was a person managing a team by text message: *How's it going? Yes, continue. It's merged.*

That settled the layout:

- **The joystick** became a radial menu of short replies: `status?`, `ok, continue`, `/compact`, `PR merged`, `auth done`, an approve-and-merge message, and a request for a Codex review.
- **The dial** turns reasoning effort up and down. Clicking it opens usage, since I had typed `/usage` 289 times.
- **The six best keys** went to the agents themselves.

## Your history stays yours

Prompt history is sensitive. Mine has client work, half-formed ideas, and probably a token I pasted at 2 a.m. So the miner is a plain Python script with no dependencies and no network calls. It opens the T3 Code database read-only and only reads the other history files.

What comes out is a short report: counts, common intents, slash commands, installed skills, detected apps, and your most repeated short prompts. Prompts longer than 75 characters are counted but never printed. Anything that matches a pattern for API keys, tokens, passwords, emails, IP addresses, or URLs with query strings is left out of the examples.

Pattern matching isn't magic, and a short prompt can still name a client. If an agent runs the script for you, its model sees the report. To check it first, run the script yourself and read the output before you share it:

```bash
python3 skills/agent-deck/scripts/mine_sessions.py
```

The report is plain Markdown, or JSON with `--json`, so you can use it with Gemini, Claude, Codex, DeepSeek, or whichever model you prefer.

## Keys that know what your agents are doing

![Close-up render of frosted keys lit blue, green, amber, white and pink](./assets/agents.png)

*Hardware render by Work Louder.*

OpenAI and Work Louder built something lovely with the Codex Micro: each Agent Key lights up with the live status of a Codex thread. I wanted that for T3 Code, where I run most of my agents. T3 Code didn't have it built in, so I wrote it.

Work Louder's Input app has an official local API, a JSON-RPC WebSocket at `ws://127.0.0.1:19147/input`. I worked against Input v1.2.0, and three messages do nearly all the work:

- **`setKeyLighting`** sets the color and effect of a single key.
- **`keyTriggered`** tells you when a key is pressed.
- **`deviceInfoChanged`** tells you when the device state changes, including the active layer.

The other half is [`t3_led_bridge.mjs`](../t3_led_bridge.mjs), one Node file with no npm dependencies. Once a second it reads T3 Code's local database, `~/.t3/userdata/statev2.sqlite`, finds the six most recently updated threads, and colors the matching keys:

| Key | Meaning |
| :--- | :--- |
| 🔵 Blue, pulsing | Thinking |
| 🟠 Amber, pulsing | Waiting for you |
| 🟢 Green | Finished in the last 30 minutes |
| 🔴 Red | Failed |
| ⚪ Dim white | Idle |

Tap a key and the bridge brings T3 Code forward and sends `⌘1` through `⌘6` to jump to that thread.

Amber is the one that changed my day. An agent waiting on me used to be invisible until I went looking. Now it pulses at the edge of my vision.

## Five layers, one profile

![Work Louder Input showing a single Matrixy profile with five layers](./media/input-app-matrixy.png)

*One profile, five layers. The bottom-right key still has its old tap/double-tap label here. More on that below.*

I started with three profiles plus the default, and kept losing track of which one I was in. Now there is one profile, `Matrixy`, and each layer has a color you can't mistake for another:

| Layer | Color | What it's for | Switches on with |
| :--- | :--- | :--- | :--- |
| 1. Agent Deck | Cyan | Agents, quick replies, effort | T3 Code |
| 2. Cockpit & Git | Purple | Models, diffs, worktrees, skills | A tap |
| 3. Founder & Apps | Amber | Jump to Slack, Xcode, WhatsApp and more | A tap |
| 4. Rex Terminal | Emerald green | Splits, tabs, git commands | Rex |
| 5. Browser PR | Rose pink | Tabs, DevTools, review replies | Chrome |

Work Louder's AppSense handles the automatic switching. Move to the terminal and the pad turns green.

The printed keycaps keep their meaning too. Across the three app-linked layers, `no mstk` is always the way out: stop an agent, interrupt a command, close a tab. `yeet` always means go: send, Enter, reload. My fingers learned one idea per key instead of three shortcuts.

## What broke along the way

The first version looked finished. Using it showed me it wasn't.

**The layer key felt slow.** I had put two actions on it: tap for one layer, double-tap for another. To tell them apart, the pad has to wait and see whether a second tap is coming, and that window was 200ms. It sounds like nothing, but on a key you press all day it feels broken. I dropped the double-tap. Now each press moves straight to the next layer, `L1 → L2 → L3 → L4 → L5 → L1`, and the color tells you where you landed.

**The live tester was a minute behind.** I built a local web page that mirrors the pad, so I could check every key as I changed it. It learned the active layer from Input's log file, which could trail reality by up to 60 seconds. The answer was already in the API: `deviceInfoChanged` carries `deviceInfo.deviceStatus.selectedLayerIndex`. After I subscribed to that, the bridge passed each layer change to the page in under 15ms.

![The live tester showing Layer 1, six agent threads with their status, and the joystick replies](./media/live-tester-dashboard.png)

*The tester at `http://127.0.0.1:4192`. Server-sent events keep it in step with the pad.*

**I needed two kinds of voice input.** Sometimes I want clean text in the prompt box. Sometimes I want the agent to get the raw audio, tone and rambling included. The wide mic key now does both, on every layer. One tap starts Handy (`⌘'`) for transcription. A double tap starts T3 Code's own recording (`⌘⇧D`), hands-free. This is the one place where the short double-tap wait is worth it.

**Hebrew turned my macros into soup.** I switch between English and Hebrew all day. A macro that types `status?` one key at a time comes out as nonsense when the Hebrew layout is active. Work Louder's `TEXT_STEP` Smart Action pastes from the clipboard and then restores it, so the text comes out right in any layout. Every text reply on the joystick now works that way.

## Build your own

![The Agent Deck landing page: Six agents. One hand.](./media/showcase-hero.png)

My layout fits my habits. Yours should fit yours, so the process is packaged as a skill for your coding agent:

```bash
npx skills add MaTriXy/agent-deck
```

Ask your agent to use it, and it will walk you through four steps:

1. **Mine** your local sessions to see what you actually repeat.
2. **Design** layers around your habits and apps.
3. **Place the keycaps.** Send a photo of your keycap tray, and it recommends which cap goes where.
4. **Install** the layout and start the live lights.

If you're happy with the result, it can also draft a post about your build. That's optional, and nothing gets posted for you.

![Work Louder Creator Micro 2 seen from above](./assets/creator-micro-2.png)

*Hardware render by Work Louder.*

To try my exact layout, clone the repo:

```bash
git clone https://github.com/MaTriXy/agent-deck
cd agent-deck
python3 build_profiles.py --install
node t3_led_bridge.mjs
```

A few things to know first:

- **`--install` replaces every profile in Input with mine.** It saves a backup of your current setup in `backups/` first.
- **Give Input a nudge.** After installing, open it and change something small, such as brightness, so it writes the layout to the pad.
- **Approve the bridge.** Click **Allow** when Input asks. macOS may also ask for Accessibility permission, which the thread-jump keys need.
- **Check the requirements.** You need macOS, Work Louder Input, and Node 22.13 or later. The live lights and thread jumping are built for T3 Code (Nightly).

You can use the mining and layout steps with another pad or another agent app. The live lights would need their own bridge.

## Make it yours

This started as a way to stop guessing which shortcuts I use. The bigger surprise was how little of my day is writing prompts, and how much of it is keeping six conversations moving. That is a job for a physical control, with a light that tells you when you're needed.

Agent Deck is free: **[github.com/MaTriXy/agent-deck](https://github.com/MaTriXy/agent-deck)**

If you build one, I'd love to see your most repeated prompt and where you put it. Tag [@elkriefy](https://x.com/elkriefy) with `#AgentDeck #WorkLouder #BuildInPublic`.

---

*Built by [MaTriXy](https://github.com/MaTriXy) ([@elkriefy](https://x.com/elkriefy)). Hardware and product renders by [Work Louder](https://www.worklouder.cc/), whose [InputKit](https://github.com/worklouder/input-kit) documents the local API. Agent Deck is an independent project.*
