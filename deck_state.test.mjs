import assert from "node:assert/strict";
import test from "node:test";

import { DECK_KEYS, allOff, localDeck, parseReport, pressedKey } from "./deck_state.mjs";

const row = (fields) => ({
  lastVisitedAt: "2026-01-02T00:00:00Z",
  completedAt: "2026-01-01T00:00:00Z",
  runStatus: "completed",
  pendingRequests: 0,
  ...fields,
});

test("a report needs every key and only known lights", () => {
  const report = allOff();
  report.next = { light: "needs", count: 2, title: "private" };
  assert.deepEqual(parseReport(report).next, { light: "needs", count: 2 });
  assert.equal(parseReport({ ...report, done: { light: "constructor" } }), null);
  assert.equal(parseReport({ next: report.next }), null);
  assert.equal(parseReport(null), null);
});

test("this computer shows its most urgent light and the others stay dark", () => {
  const deck = localDeck([row({ runStatus: "running" }), row({ runStatus: "waiting", pendingRequests: 1 })]);
  assert.equal(deck["machine.1"].light, "needs");
  assert.equal(deck.next.light, "needs");
  assert.equal(deck.done.light, "quiet");
  assert.equal(deck["machine.2"].light, "off");
});

test("finished work is green until it has been opened", () => {
  const unseen = row({ completedAt: "2026-01-03T00:00:00Z" });
  assert.equal(localDeck([unseen])["machine.1"].light, "done");
  assert.equal(localDeck([row({})])["machine.1"].light, "quiet");
  assert.equal(localDeck([])["machine.1"].light, "quiet");
});

test("one tap counts once", () => {
  assert.equal(pressedKey("deck.machine.3", "press"), "machine.3");
  assert.equal(pressedKey("deck.pile", "click"), "pile");
  assert.equal(pressedKey("deck.next", "release"), null);
  assert.equal(pressedKey("deck.machine.9", "press"), null);
  assert.equal(DECK_KEYS.length, 6);
});
