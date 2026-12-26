import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import { deckPress, deckReport, type Deck, type DeckKey, type DeckThread } from "./deck.logic";
import { pileThreadKey } from "./pile.logic";

/** The Agent Deck helper on this computer, which drives the macro pad's lights. */
const HELPER = "http://127.0.0.1:4192";
const RETRY_MS = 15_000;
/** Threads change on every streamed word; the lights don't need to. */
const SETTLE_MS = 200;

let current: Deck | null = null;
let sent = "";
let timer: ReturnType<typeof setTimeout> | null = null;
let connected = false;
let openThread: ((thread: DeckThread) => void) | null = null;

function send() {
  timer = null;
  if (!connected || current === null) return;
  const body = JSON.stringify(deckReport(current));
  if (body === sent) return;
  sent = body;
  fetch(`${HELPER}/deck`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  }).then(
    (response) => {
      if (!response.ok) sent = "";
    },
    () => {
      sent = "";
    },
  );
}

export const readDeck = () => current;

export function publishDeck(readLatest: () => Deck) {
  if (timer !== null) return;
  timer = setTimeout(() => {
    current = readLatest();
    send();
  }, SETTLE_MS);
}

/** Stays connected while the app is open, and quietly tries again when the helper is not running. */
export function connectDeck(handlers: {
  readonly press: (key: DeckKey | "pile") => void;
  readonly open: (thread: DeckThread) => void;
}): () => void {
  let source: EventSource | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const connect = () => {
    source = new EventSource(`${HELPER}/events`);
    source.addEventListener("open", () => {
      connected = true;
      sent = "";
      send();
    });
    source.addEventListener("message", (event) => {
      const key = deckPress(String(event.data));
      if (key !== null) handlers.press(key);
    });
    source.addEventListener("error", () => {
      connected = false;
      source?.close();
      retry = setTimeout(connect, RETRY_MS);
    });
  };
  openThread = handlers.open;
  connect();
  return () => {
    connected = false;
    openThread = null;
    clearTimeout(retry);
    source?.close();
  };
}

/**
 * With the pad connected, "send and go to next" goes to the thread that has waited longest for the
 * person. Null leaves the choice to the sidebar's order.
 */
export function planDeckAdvance(from: ScopedThreadRef): (() => void) | null {
  if (!connected || current === null || openThread === null) return null;
  const fromKey = pileThreadKey({ environmentId: from.environmentId, id: from.threadId });
  const next = current.next.threads.find((thread) => pileThreadKey(thread) !== fromKey);
  const open = openThread;
  return next ? () => open(next) : null;
}
