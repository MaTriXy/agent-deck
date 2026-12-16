# X Launch Thread — Agent Deck

Seven posts, each within 280 characters. Copy only the text in the blocks. File paths are relative to `docs/`.

## Post 1 — Hook

```text
I mined 6,000+ of my own AI sessions (90,000+ messages, locally PII-redacted to 28K+ prompts) to see what I really do all day.

Mostly "ok", "continue" and "status?"

So I put them on a macro pad & wired its keys to glow live when my agents need me.

Agent Deck is free 🧵
```

- **Media (image):** `./media/hardware-cyan-glow.jpg`
- **Better, if recorded (video, 10–15s):** Overhead shot of the pad. One key pulses blue, turns amber, you tap it, and T3 Code opens on that thread.
- **Alt text:** A Creator Micro 2 on a desk with six frosted keys glowing cyan.

## Post 2 — The data

```text
Most macro pads fail because you guess what to put on them.

My history had the answer:

ok / yes / continue: 582+
status?: 325+
/usage: 289
/compact: 239
PR merged: 117+

I'm not writing prompts. I'm managing a team by text message.
```

- **Media (image):** `./media/input-app-matrixy.png`
- **Alt text:** Work Louder Input showing one profile named Matrixy with five layers.

## Post 3 — Live lights

```text
OpenAI's Codex Micro has keys that show live agent status. I wanted that in T3 Code, so I built it.

🔵 thinking
🟠 needs you
🟢 done
🔴 failed
⚪ idle

Tap a key to jump to that thread.

It's one Node file on Work Louder's local API. No npm dependencies.
```

- **Media (video, 10s, to record):** Close-up of the six keys while several agents run. Show at least one blue-to-amber change and one tap.
- **Fallback image:** `./assets/agents.png` (credit Work Louder)
- **Alt text:** Close-up of frosted keys lit blue, green, amber, white and pink.

## Post 4 — What broke

```text
Version one looked finished. Then I used it.

• Layer key waited 200ms for a double tap. Now it's one instant tap.
• Live tester ran up to 60s behind. Now the bridge relays layer changes in <15ms.
• Hebrew layout garbled my macros. Now they paste.
```

- **Media (video, 8s, to record):** Pad and tester side by side. Tap through all five colors while the page follows.
- **Fallback image:** `./media/live-tester-dashboard.png`
- **Alt text:** The live tester page showing the pad layout and six agent threads with their status.

## Post 5 — Voice

```text
My favorite key is the big one under my thumb.

Tap: speak, and Handy types it as text.
Double tap: T3 Code records the raw audio, hands-free.

It does the same thing on all five layers, whether I'm in T3 Code, the terminal or Chrome.
```

- **Media (video, 10s, to record):** Thumb taps the mic key and text appears. Then a double tap starts a T3 Code recording.
- **Fallback image:** `./assets/creator-micro-2.png` (credit Work Louder)
- **Alt text:** Work Louder Creator Micro 2 seen from above.

## Post 6 — Privacy

```text
"You read ALL your prompts?"

A local, read-only script did. It makes no network calls.

It reports counts and short repeated prompts, and skips any that look like keys, tokens, emails or IPs.

Read the report, then give it to whichever model you like.
```

- **Media (image, to capture):** Terminal running `mine_sessions.py`. Crop to the Top Workflow Intents section, because the Sources section shows your home folder path.
- **Alt text:** Terminal report listing the most common workflow intents and their counts.

## Post 7 — Call to action

```text
Build one from your own history:

npx skills add MaTriXy/agent-deck

Send your agent a photo of your keycaps and it'll suggest where each one goes.

Free on GitHub:
https://github.com/MaTriXy/agent-deck

What's your most repeated prompt?

#AgentDeck #WorkLouder #BuildInPublic
```

- **Media (image):** `./media/showcase-hero.png`
- **Alt text:** The Agent Deck landing page with the headline "Six agents. One hand."

## Optional reply — Full article

```text
The full story, including everything that broke: [ARTICLE URL]

Built by @elkriefy. Hardware by Work Louder.
```
