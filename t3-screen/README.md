# The T3 Code screen

**Unofficial.** This is an add-on for [T3 Code](https://github.com/pingdotgg/t3code). It is not affiliated with, endorsed by or maintained by T3 Tools, Inc.

It adds four things to the T3 Code desktop app:

- **The pile:** one page with everything that waits for you, from every machine: questions, finished work and pull requests. Open it from the sidebar or the pad.
- **A summary strip** above each thread: the result, what it needs from you, and any catch.
- **Machine colors,** so you can see which computer a thread runs on.
- **The pad link:** lights for all your machines, and taps that open the right thread. Sending a message takes you to whoever has waited longest.

## Build it

You need macOS, Git and Node.js 24 or newer. There is no ready-made download: your computer builds it from T3 Code's public source.

```bash
node t3-screen/build.mjs   # makes settings.ts and stops, so you can fill it in
node t3-screen/build.mjs   # builds; the first time downloads several GB
```

Put your name, GitHub account and machines in `t3-screen/settings.ts`. Git ignores that file.

Then open **View → Use Custom Frontend…** in T3 Code, paste the folder the script prints, and choose **Trust and Use**. **View → Restore Bundled Frontend** brings the normal screen back.

> A custom frontend can read your conversations and run commands, like T3 Code itself. Read the code before you trust it.

## When T3 Code updates

[`T3_VERSION`](./T3_VERSION) says which releases this was made for. For another one, run `node t3-screen/build.mjs --t3 <release tag>`. If T3 Code changed the places the screen plugs into, the script says so and stops.

## What's here

- [`custom/`](./custom) holds the screen, and goes to `apps/web/src/custom`.
- [`t3.patch`](./t3.patch) holds the small edits to T3 Code's own files. That code is under T3 Code's [MIT license](https://github.com/pingdotgg/t3code/blob/main/LICENSE), copyright 2026 T3 Tools Inc.
