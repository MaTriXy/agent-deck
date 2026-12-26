import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";

import { pileThreadKey } from "./pile.logic";

/** What a key on the macro pad says. "off" is a machine that is not connected. */
export type DeckLight = "needs" | "working" | "done" | "quiet" | "off";

export const DECK_KEYS = [
  "next",
  "done",
  "machine.1",
  "machine.2",
  "machine.3",
  "machine.4",
] as const;
export type DeckKey = (typeof DECK_KEYS)[number];

export type DeckThread = EnvironmentThreadShell;

export interface DeckSlot {
  readonly light: DeckLight;
  /** The threads a tap goes through, the first one first. */
  readonly threads: ReadonlyArray<DeckThread>;
}
export type Deck = Readonly<Record<DeckKey, DeckSlot>>;

const time = (value: string | null | undefined) => {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? 0 : parsed;
};

export function lightOf(thread: DeckThread): Exclude<DeckLight, "off"> {
  switch (resolveThreadListRowStatus(thread)) {
    case "approval":
    case "input":
    case "action":
    case "request":
    case "failed":
      return "needs";
    case "preparing":
    case "working":
    case "waiting":
      return "working";
    // A usage limit ends by itself, so it asks nothing of the person.
    case "limited":
      return "quiet";
    default:
      return hasUnseenCompletion(thread) ? "done" : "quiet";
  }
}

const isOnDeck = (thread: DeckThread, now: string) =>
  thread.archivedAt === null &&
  thread.deletedAt === null &&
  thread.settledOverride !== "settled" &&
  isListedThreadLineage(thread.lineage) &&
  thread.delegatedFrom === null &&
  !effectiveSnoozed(thread, { now });

/** `machines` holds the environment of each machine key, or null when it is not connected. */
export function buildDeck(input: {
  readonly threads: ReadonlyArray<DeckThread>;
  readonly machines: ReadonlyArray<string | null>;
  readonly now: string;
}): Deck {
  const connected = new Set(input.machines.filter((id) => id !== null));
  const lit = input.threads
    .filter((thread) => connected.has(thread.environmentId) && isOnDeck(thread, input.now))
    .map((thread) => ({ thread, light: lightOf(thread) }))
    .sort((left, right) => time(right.thread.updatedAt) - time(left.thread.updatedAt));
  const pick = (light: DeckLight, environmentId?: string) => {
    const threads = lit
      .filter(
        (entry) =>
          entry.light === light &&
          (environmentId === undefined || entry.thread.environmentId === environmentId),
      )
      .map(({ thread }) => thread);
    // Whoever has waited longest goes first; anything else is newest first.
    return light === "needs" ? threads.reverse() : threads;
  };
  const slot = (light: "needs" | "done"): DeckSlot => {
    const threads = pick(light);
    return { light: threads.length > 0 ? light : "quiet", threads };
  };
  const machine = (index: number): DeckSlot => {
    const environmentId = input.machines[index] ?? null;
    if (environmentId === null) return { light: "off", threads: [] };
    for (const light of ["needs", "working", "done"] as const) {
      const threads = pick(light, environmentId);
      // Finished work is worth opening before work that is still going on.
      if (light === "working" && threads.length > 0)
        return { light, threads: [...pick("done", environmentId), ...threads] };
      if (threads.length > 0) return { light, threads };
    }
    return { light: "quiet", threads: pick("quiet", environmentId) };
  };
  return {
    next: slot("needs"),
    done: slot("done"),
    "machine.1": machine(0),
    "machine.2": machine(1),
    "machine.3": machine(2),
    "machine.4": machine(3),
  };
}

/** The thread a tap opens: the first, or the one after the open thread when that is in the list. */
export function deckTarget(slot: DeckSlot, openKey: string | null): DeckThread | null {
  const open = slot.threads.findIndex((thread) => pileThreadKey(thread) === openKey);
  return slot.threads[(open + 1) % Math.max(1, slot.threads.length)] ?? null;
}

/** What the pad's helper program is told. No titles or names leave the app. */
export const deckReport = (deck: Deck) =>
  Object.fromEntries(
    DECK_KEYS.map((key) => [
      key,
      { light: deck[key].light, count: deck[key].light === "off" ? 0 : deck[key].threads.length },
    ]),
  );

/** "deck.machine.2" is a key press; anything else on the stream is not ours. */
export function deckPress(data: string): DeckKey | "pile" | null {
  try {
    const event = JSON.parse(data) as { type?: unknown; identifier?: unknown; action?: unknown };
    if (event.type !== "keyTriggered" || typeof event.identifier !== "string") return null;
    if (event.action !== "press" && event.action !== "click") return null;
    if (event.identifier === "deck.pile") return "pile";
    return DECK_KEYS.find((key) => event.identifier === `deck.${key}`) ?? null;
  } catch {
    return null;
  }
}
