import { describe, expect, it } from "vite-plus/test";

import { buildDeck, deckPress, deckReport, deckTarget, type DeckThread } from "./deck.logic";
import { pileThreadKey } from "./pile.logic";

const NOW = "2026-01-10T12:00:00Z";
const MACHINES = ["mac", "atlas", "birch", null];

const thread = (id: string, environmentId: string, fields: object = {}) =>
  ({
    id,
    environmentId,
    title: `Secret ${id}`,
    archivedAt: null,
    deletedAt: null,
    settledOverride: null,
    snoozedUntil: null,
    delegatedFrom: null,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: id },
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingBackgroundTasks: [],
    runtime: null,
    connectionPhase: "connected",
    source: {},
    latestRun: { status: "completed", completedAt: "2026-01-10T10:00:00Z" },
    lastVisitedAt: "2026-01-10T11:00:00Z",
    updatedAt: "2026-01-10T10:00:00Z",
    ...fields,
  }) as unknown as DeckThread;

const asks = (updatedAt: string) => ({ hasPendingUserInput: true, updatedAt });
const running = { runtime: { status: "running" } };
const unseen = { lastVisitedAt: "2026-01-10T09:00:00Z" };
const deckOf = (...threads: DeckThread[]) => buildDeck({ threads, machines: MACHINES, now: NOW });
const ids = (threads: ReadonlyArray<DeckThread>) => threads.map(({ id }) => id);

describe("buildDeck", () => {
  it("gives each machine its most urgent light", () => {
    const deck = deckOf(
      thread("a", "mac", running),
      thread("b", "atlas", running),
      thread("c", "atlas", asks("2026-01-10T11:00:00Z")),
      thread("d", "birch", unseen),
    );
    expect(deck["machine.1"].light).toBe("working");
    expect(deck["machine.2"].light).toBe("needs");
    expect(ids(deck["machine.2"].threads)).toEqual(["c"]);
    expect(deck["machine.3"].light).toBe("done");
    expect(deck["machine.4"].light).toBe("off");
  });

  it("puts whoever waited longest first, across machines", () => {
    const deck = deckOf(
      thread("new", "mac", asks("2026-01-10T11:30:00Z")),
      thread("old", "birch", asks("2026-01-10T08:00:00Z")),
    );
    expect(deck.next.light).toBe("needs");
    expect(ids(deck.next.threads)).toEqual(["old", "new"]);
  });

  it("opens finished work before running work on a busy machine", () => {
    const deck = deckOf(thread("run", "mac", running), thread("done", "mac", unseen));
    expect(deck["machine.1"].light).toBe("working");
    expect(ids(deck["machine.1"].threads)).toEqual(["done", "run"]);
  });

  it("is red for a failure until it has been seen", () => {
    const failed = {
      runtime: { status: "failed" },
      latestRun: { status: "failed", completedAt: "2026-01-10T10:00:00Z" },
    };
    expect(deckOf(thread("a", "mac", { ...failed, ...unseen })).next.light).toBe("needs");
    expect(deckOf(thread("a", "mac", failed)).next.light).toBe("quiet");
  });

  it("leaves out threads the sidebar has put away, subagents and unknown machines", () => {
    const deck = deckOf(
      thread("a", "mac", { ...asks(NOW), archivedAt: NOW }),
      thread("b", "mac", { ...asks(NOW), settledOverride: "settled" }),
      thread("c", "mac", { ...asks(NOW), delegatedFrom: { threadId: "x" } }),
      thread("d", "elsewhere", asks(NOW)),
    );
    expect(deck.next).toEqual({ light: "quiet", threads: [] });
    expect(deck["machine.1"].light).toBe("quiet");
  });
});

describe("deckTarget", () => {
  const slot = deckOf(
    thread("a", "mac", asks("2026-01-10T08:00:00Z")),
    thread("b", "mac", asks("2026-01-10T09:00:00Z")),
  ).next;
  const key = (id: string) => pileThreadKey({ environmentId: "mac", id } as DeckThread);

  it("starts at the first and goes round with each tap", () => {
    expect(deckTarget(slot, null)?.id).toBe("a");
    expect(deckTarget(slot, key("elsewhere"))?.id).toBe("a");
    expect(deckTarget(slot, key("a"))?.id).toBe("b");
    expect(deckTarget(slot, key("b"))?.id).toBe("a");
  });

  it("has nothing to open on an empty key", () => {
    expect(deckTarget({ light: "quiet", threads: [] }, null)).toBeNull();
  });
});

it("tells the helper lights and counts, never titles", () => {
  const report = deckReport(deckOf(thread("a", "mac", asks(NOW))));
  expect(report.next).toEqual({ light: "needs", count: 1 });
  expect(JSON.stringify(report)).not.toContain("Secret");
});

describe("deckPress", () => {
  const event = (identifier: string, action = "press") =>
    JSON.stringify({ type: "keyTriggered", identifier, action });

  it("reads a tap once", () => {
    expect(deckPress(event("deck.machine.2"))).toBe("machine.2");
    expect(deckPress(event("deck.pile", "click"))).toBe("pile");
    expect(deckPress(event("deck.next", "release"))).toBeNull();
  });

  it("ignores everything else", () => {
    expect(deckPress(event("deck.machine.9"))).toBeNull();
    expect(deckPress(event("t3.agent.1"))).toBeNull();
    expect(deckPress(JSON.stringify({ type: "state" }))).toBeNull();
    expect(deckPress("not json")).toBeNull();
  });
});
