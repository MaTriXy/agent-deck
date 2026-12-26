// Made by build_profiles.py from layout.json. Don't edit.
window.DECK_LAYERS = [
 {
  "num": 1,
  "name": "Agent Deck",
  "color": "#00D4FF",
  "app": "T3 Code (Nightly)",
  "dial": [
   "Effort −/+",
   "Click: ⌘U"
  ],
  "keys": [
   {
    "pos": "R0C1",
    "cap": "Clear",
    "clear": true,
    "main": "Next",
    "hint": "Who needs you",
    "press": "",
    "api": "deck.next"
   },
   {
    "pos": "R0C2",
    "cap": "Clear",
    "clear": true,
    "main": "Done",
    "hint": "Finished, unread",
    "press": "",
    "api": "deck.done"
   },
   {
    "pos": "R1C0",
    "cap": "Clear",
    "clear": true,
    "main": "Machine 1",
    "hint": "This Mac",
    "press": "",
    "api": "deck.machine.1"
   },
   {
    "pos": "R1C1",
    "cap": "Clear",
    "clear": true,
    "main": "Machine 2",
    "hint": "Live light",
    "press": "",
    "api": "deck.machine.2"
   },
   {
    "pos": "R1C2",
    "cap": "Clear",
    "clear": true,
    "main": "Machine 3",
    "hint": "Live light",
    "press": "",
    "api": "deck.machine.3"
   },
   {
    "pos": "R1C3",
    "cap": "Clear",
    "clear": true,
    "main": "Machine 4",
    "hint": "Live light",
    "press": "",
    "api": "deck.machine.4"
   },
   {
    "pos": "R2C0",
    "cap": "no mstk",
    "clear": false,
    "main": "Stop (Esc)",
    "hint": "Hold: Undo ⌘Z",
    "press": "esc",
    "api": ""
   },
   {
    "pos": "R2C1",
    "cap": "yeet",
    "clear": false,
    "main": "Send+Next",
    "hint": "Hold:Steer 2×:BG",
    "press": "cmd+enter",
    "api": ""
   },
   {
    "pos": "R2C2",
    "cap": "❖ Grid",
    "clear": false,
    "main": "The pile",
    "hint": "All decisions",
    "press": "",
    "api": "deck.pile"
   },
   {
    "pos": "R2C3",
    "cap": "✎ New",
    "clear": false,
    "main": "New Thread",
    "hint": "Hold:Loc 2×:Scr",
    "press": "cmd+n",
    "api": ""
   },
   {
    "pos": "R3C1",
    "cap": "🎙️ Wide mic",
    "clear": false,
    "main": "Tap: Handy (⌘')",
    "hint": "2×: T3 Audio (⌘⇧D)",
    "press": "cmd+'",
    "api": ""
   },
   {
    "pos": "R3C3",
    "cap": "Clear",
    "clear": true,
    "main": "→ Layer 2",
    "hint": "Switch",
    "press": "",
    "api": ""
   }
  ],
  "joystick": [
   {
    "label": "status?",
    "text": "status? tldr plz"
   },
   {
    "label": "yes",
    "text": "yes"
   },
   {
    "label": "/compact",
    "text": "/compact"
   },
   {
    "label": "PR merged",
    "text": "PR merged"
   },
   {
    "label": "auth done",
    "text": "auth done"
   },
   {
    "label": "ok, continue",
    "text": "ok, continue"
   },
   {
    "label": "Tag Codex Review",
    "text": "plz tag codex to review"
   }
  ]
 },
 {
  "num": 2,
  "name": "Cockpit & Git",
  "color": "#A855F7",
  "app": "",
  "dial": [
   "Threads",
   "Click: Settle"
  ],
  "keys": [
   {
    "pos": "R0C1",
    "cap": "Clear",
    "clear": true,
    "main": "Model Picker",
    "hint": "⌘⇧M",
    "press": "cmd+shift+m",
    "api": ""
   },
   {
    "pos": "R0C2",
    "cap": "Clear",
    "clear": true,
    "main": "Plan / Auto",
    "hint": "⌘⇧A",
    "press": "cmd+shift+a",
    "api": ""
   },
   {
    "pos": "R1C0",
    "cap": "Clear",
    "clear": true,
    "main": "Diff Toggle",
    "hint": "⌘D",
    "press": "cmd+d",
    "api": ""
   },
   {
    "pos": "R1C1",
    "cap": "Clear",
    "clear": true,
    "main": "Worktree",
    "hint": "⌘⇧X",
    "press": "cmd+shift+x",
    "api": ""
   },
   {
    "pos": "R1C2",
    "cap": "Clear",
    "clear": true,
    "main": "Branch",
    "hint": "⌘⇧G",
    "press": "cmd+shift+g",
    "api": ""
   },
   {
    "pos": "R1C3",
    "cap": "Clear",
    "clear": true,
    "main": "Settle",
    "hint": "Hold: Pin ⌘⇧P",
    "press": "cmd+shift+s",
    "api": ""
   },
   {
    "pos": "R2C0",
    "cap": "no mstk",
    "clear": false,
    "main": "Terminal",
    "hint": "⌘J",
    "press": "cmd+j",
    "api": ""
   },
   {
    "pos": "R2C1",
    "cap": "yeet",
    "clear": false,
    "main": "Preview",
    "hint": "⌘⇧J",
    "press": "cmd+shift+j",
    "api": ""
   },
   {
    "pos": "R2C2",
    "cap": "❖ Grid",
    "clear": false,
    "main": "Copy PR #",
    "hint": "Hold: Ref ⌘⇧C",
    "press": "cmd+shift+k",
    "api": ""
   },
   {
    "pos": "R2C3",
    "cap": "✎ New",
    "clear": false,
    "main": "File Picker",
    "hint": "Hold: Stash ⌘S",
    "press": "cmd+p",
    "api": ""
   },
   {
    "pos": "R3C1",
    "cap": "🎙️ Wide mic",
    "clear": false,
    "main": "Tap: Handy (⌘')",
    "hint": "2×: T3 Audio (⌘⇧D)",
    "press": "cmd+'",
    "api": ""
   },
   {
    "pos": "R3C3",
    "cap": "Clear",
    "clear": true,
    "main": "→ Layer 3",
    "hint": "Switch",
    "press": "",
    "api": ""
   }
  ],
  "joystick": [
   {
    "label": "/plan",
    "text": "/plan "
   },
   {
    "label": "/grill-me",
    "text": "/grill-me "
   },
   {
    "label": "/boost",
    "text": "/boost "
   },
   {
    "label": "/learn",
    "text": "/learn "
   },
   {
    "label": "Review Agent Skill",
    "text": "Use the review-agent skill to audit this diff for bugs, edge cases, and regressions."
   },
   {
    "label": "Commit, Push & PR",
    "text": "Commit these changes, push the branch, and open a clean PR."
   },
   {
    "label": "Build, Test & Fix",
    "text": "Run the build and tests, and fix any failures."
   }
  ]
 },
 {
  "num": 3,
  "name": "Founder & Apps",
  "color": "#F59E0B",
  "app": "",
  "dial": [
   "Vol −/+",
   "Click: Play"
  ],
  "keys": [
   {
    "pos": "R0C1",
    "cap": "Clear",
    "clear": true,
    "main": "T3 Code",
    "hint": "Focus",
    "press": "",
    "api": ""
   },
   {
    "pos": "R0C2",
    "cap": "Clear",
    "clear": true,
    "main": "Rex",
    "hint": "Focus",
    "press": "",
    "api": ""
   },
   {
    "pos": "R1C0",
    "cap": "Clear",
    "clear": true,
    "main": "Chrome",
    "hint": "Focus",
    "press": "",
    "api": ""
   },
   {
    "pos": "R1C1",
    "cap": "Clear",
    "clear": true,
    "main": "WhatsApp",
    "hint": "Focus",
    "press": "",
    "api": ""
   },
   {
    "pos": "R1C2",
    "cap": "Clear",
    "clear": true,
    "main": "Telegram",
    "hint": "Focus",
    "press": "",
    "api": ""
   },
   {
    "pos": "R1C3",
    "cap": "Clear",
    "clear": true,
    "main": "Xcode",
    "hint": "Focus",
    "press": "",
    "api": ""
   },
   {
    "pos": "R2C0",
    "cap": "no mstk",
    "clear": false,
    "main": "Slack",
    "hint": "Focus",
    "press": "",
    "api": ""
   },
   {
    "pos": "R2C1",
    "cap": "yeet",
    "clear": false,
    "main": "Raycast",
    "hint": "Focus",
    "press": "",
    "api": ""
   },
   {
    "pos": "R2C2",
    "cap": "❖ Grid",
    "clear": false,
    "main": "CheatSheet",
    "hint": "Toggle",
    "press": "",
    "api": ""
   },
   {
    "pos": "R2C3",
    "cap": "✎ New",
    "clear": false,
    "main": "Screenshot",
    "hint": "⌘⌃⇧4",
    "press": "cmd+ctrl+shift+4",
    "api": ""
   },
   {
    "pos": "R3C1",
    "cap": "🎙️ Wide mic",
    "clear": false,
    "main": "Tap: Handy (⌘')",
    "hint": "2×: T3 Audio (⌘⇧D)",
    "press": "cmd+'",
    "api": ""
   },
   {
    "pos": "R3C3",
    "cap": "Clear",
    "clear": true,
    "main": "→ Layer 4",
    "hint": "Switch",
    "press": "",
    "api": ""
   }
  ],
  "joystick": [
   {
    "label": "status?",
    "text": "status? tldr plz"
   },
   {
    "label": "ok, continue",
    "text": "ok, continue"
   },
   {
    "label": "/compact",
    "text": "/compact"
   },
   {
    "label": "PR merged",
    "text": "PR merged"
   },
   {
    "label": "auth done",
    "text": "auth done"
   },
   {
    "label": "LGTM — merge PR",
    "text": "LGTM — please merge the PR and clean up."
   },
   {
    "label": "Tag Codex Review",
    "text": "plz tag codex to review"
   }
  ]
 },
 {
  "num": 4,
  "name": "Rex Terminal",
  "color": "#10B981",
  "app": "Rex",
  "dial": [
   "Tabs −/+",
   "Click: ⌘T"
  ],
  "keys": [
   {
    "pos": "R0C1",
    "cap": "Clear",
    "clear": true,
    "main": "Split →",
    "hint": "⌘D",
    "press": "cmd+d",
    "api": ""
   },
   {
    "pos": "R0C2",
    "cap": "Clear",
    "clear": true,
    "main": "Split ↓",
    "hint": "⌘⇧D",
    "press": "cmd+shift+d",
    "api": ""
   },
   {
    "pos": "R1C0",
    "cap": "Clear",
    "clear": true,
    "main": "Copy",
    "hint": "⌘C",
    "press": "cmd+c",
    "api": ""
   },
   {
    "pos": "R1C1",
    "cap": "Clear",
    "clear": true,
    "main": "Paste",
    "hint": "⌘V",
    "press": "cmd+v",
    "api": ""
   },
   {
    "pos": "R1C2",
    "cap": "Clear",
    "clear": true,
    "main": "Zoom Pane",
    "hint": "⌘⇧↵",
    "press": "cmd+shift+enter",
    "api": ""
   },
   {
    "pos": "R1C3",
    "cap": "Clear",
    "clear": true,
    "main": "Close",
    "hint": "⌘W",
    "press": "cmd+w",
    "api": ""
   },
   {
    "pos": "R2C0",
    "cap": "no mstk",
    "clear": false,
    "main": "Ctrl+C",
    "hint": "Interrupt",
    "press": "ctrl+c",
    "api": ""
   },
   {
    "pos": "R2C1",
    "cap": "yeet",
    "clear": false,
    "main": "Enter",
    "hint": "Execute",
    "press": "enter",
    "api": ""
   },
   {
    "pos": "R2C2",
    "cap": "❖ Grid",
    "clear": false,
    "main": "Clear",
    "hint": "⌘K",
    "press": "cmd+k",
    "api": ""
   },
   {
    "pos": "R2C3",
    "cap": "✎ New",
    "clear": false,
    "main": "New Tab",
    "hint": "⌘T",
    "press": "cmd+t",
    "api": ""
   },
   {
    "pos": "R3C1",
    "cap": "🎙️ Wide mic",
    "clear": false,
    "main": "Tap: Handy (⌘')",
    "hint": "2×: T3 Audio (⌘⇧D)",
    "press": "cmd+'",
    "api": ""
   },
   {
    "pos": "R3C3",
    "cap": "Clear",
    "clear": true,
    "main": "→ Layer 5",
    "hint": "Switch",
    "press": "",
    "api": ""
   }
  ],
  "joystick": [
   {
    "label": "git status",
    "text": "git status"
   },
   {
    "label": "git diff --stat",
    "text": "git diff --stat"
   },
   {
    "label": "git push",
    "text": "git push"
   },
   {
    "label": "rex ls",
    "text": "rex ls"
   },
   {
    "label": "/clear",
    "text": "/clear"
   },
   {
    "label": "/compact",
    "text": "/compact"
   },
   {
    "label": "/usage",
    "text": "/usage"
   }
  ]
 },
 {
  "num": 5,
  "name": "Browser PR",
  "color": "#F43F5E",
  "app": "Google Chrome",
  "dial": [
   "Tabs −/+",
   "Click: ⌘R"
  ],
  "keys": [
   {
    "pos": "R0C1",
    "cap": "Clear",
    "clear": true,
    "main": "Back",
    "hint": "⌘[",
    "press": "cmd+[",
    "api": ""
   },
   {
    "pos": "R0C2",
    "cap": "Clear",
    "clear": true,
    "main": "Forward",
    "hint": "⌘]",
    "press": "cmd+]",
    "api": ""
   },
   {
    "pos": "R1C0",
    "cap": "Clear",
    "clear": true,
    "main": "Focus URL",
    "hint": "⌘L",
    "press": "cmd+l",
    "api": ""
   },
   {
    "pos": "R1C1",
    "cap": "Clear",
    "clear": true,
    "main": "Copy",
    "hint": "⌘C",
    "press": "cmd+c",
    "api": ""
   },
   {
    "pos": "R1C2",
    "cap": "Clear",
    "clear": true,
    "main": "Reopen Tab",
    "hint": "⌘⇧T",
    "press": "cmd+shift+t",
    "api": ""
   },
   {
    "pos": "R1C3",
    "cap": "Clear",
    "clear": true,
    "main": "DevTools",
    "hint": "⌘⌥I",
    "press": "cmd+alt+i",
    "api": ""
   },
   {
    "pos": "R2C0",
    "cap": "no mstk",
    "clear": false,
    "main": "Close",
    "hint": "⌘W",
    "press": "cmd+w",
    "api": ""
   },
   {
    "pos": "R2C1",
    "cap": "yeet",
    "clear": false,
    "main": "Reload",
    "hint": "⌘R",
    "press": "cmd+r",
    "api": ""
   },
   {
    "pos": "R2C2",
    "cap": "❖ Grid",
    "clear": false,
    "main": "Find",
    "hint": "⌘F",
    "press": "cmd+f",
    "api": ""
   },
   {
    "pos": "R2C3",
    "cap": "✎ New",
    "clear": false,
    "main": "New Tab",
    "hint": "⌘T",
    "press": "cmd+t",
    "api": ""
   },
   {
    "pos": "R3C1",
    "cap": "🎙️ Wide mic",
    "clear": false,
    "main": "Tap: Handy (⌘')",
    "hint": "2×: T3 Audio (⌘⇧D)",
    "press": "cmd+'",
    "api": ""
   },
   {
    "pos": "R3C3",
    "cap": "Clear",
    "clear": true,
    "main": "→ Layer 1",
    "hint": "Switch",
    "press": "",
    "api": ""
   }
  ],
  "joystick": [
   {
    "label": "LGTM",
    "text": "LGTM — approved!"
   },
   {
    "label": "PR merged",
    "text": "PR merged"
   },
   {
    "label": "@codex review",
    "text": "@codex review"
   },
   {
    "label": "Address comments",
    "text": "Please address the review comments."
   },
   {
    "label": "Rebase main",
    "text": "Please rebase on latest main."
   },
   {
    "label": "Check CI",
    "text": "CI failed — please inspect logs and fix."
   },
   {
    "label": "Ready to merge",
    "text": "Looks good, ready to merge."
   }
  ]
 }
];
