import { describe, expect, it } from "vite-plus/test";

import {
  agentWork,
  buildPile,
  finalReportMessage,
  mentionedPullRequests,
  personAction,
  pileChanges,
  pileThreadKey,
  reportTargets,
  searchPile,
  snapshotPile,
  type PileReport,
  type PileThread,
} from "./pile.logic";
import { readGate, type LivePullRequest } from "./gate.logic";
import type { RankedPullRequest } from "./threadReport";
import { SETTINGS } from "./settings";

const NOW = Date.parse("2026-01-10T00:00:00Z");

function link(repository: string, number: number, overrides: object = {}, snapshot: object = {}) {
  return {
    host: "github.com",
    repository,
    number,
    url: `https://github.com/${repository}/pull/${number}`,
    source: "agent",
    linkedAt: "2026-01-01T00:00:00Z",
    stack: null,
    snapshot: {
      state: "open",
      title: `Title ${repository} ${number}`,
      isDraft: false,
      syncedAt: "2026-01-02T00:00:00Z",
      checksState: "passing",
      mergeability: "mergeable",
      ...snapshot,
    },
    ...overrides,
  };
}

const thread = (id: string, overrides: object = {}) =>
  ({
    environmentId: "env",
    id,
    projectId: "project",
    title: id,
    pullRequests: [],
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: id },
    delegatedFrom: null,
    archivedAt: null,
    deletedAt: null,
    settledAt: null,
    settledOverride: null,
    latestRun: null,
    latestUserMessageAt: null,
    modelSelection: { instanceId: "claudeAgent", model: "claude-opus-5-6" },
    updatedAt: "2026-01-05T00:00:00Z",
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    ...overrides,
  }) as unknown as PileThread;

const rank = (repository: string, number: number, risk: RankedPullRequest["risk"], win = "high") =>
  ({ repository, number, risk, win, label: null, change: null }) as RankedPullRequest;

const report = (ranked: RankedPullRequest[], writtenAt = 1, needsYou: string[] = []) =>
  ({
    updatedAt: "",
    writtenAt,
    failed: false,
    report: { result: null, catches: [], needsYou, ranked },
  }) satisfies PileReport;

const reportsOf = (...entries: [PileThread, PileReport][]) =>
  new Map(entries.map(([owner, value]) => [pileThreadKey(owner), value]));

const numbers = (rows: ReturnType<typeof buildPile>["yours"]) =>
  rows.flatMap((row) => row.pullRequests.map(({ number }) => number));

const HEAD = "a".repeat(40);
/** A read of GitHub where Codex and Gemini found nothing, unless told otherwise. */
function read(overrides: Partial<LivePullRequest> = {}, reviews: Record<string, string> = {}) {
  const all = { codex: "clear", gemini: "clear", ...reviews };
  const saved = Object.fromEntries(
    Object.entries(all).map(([name, verdict]) => [name, { sha: HEAD, verdict }]),
  );
  const body = `<!-- pr-gate:v1 ${JSON.stringify({ reviews: saved })} -->`;
  return {
    readAt: NOW,
    state: "open",
    isDraft: false,
    headSha: HEAD,
    checks: "passing",
    mergeability: "mergeable",
    openComments: 0,
    incomplete: false,
    gate: readGate(
      [
        {
          author: { login: SETTINGS.githubLogins[0]!, name: null, avatarUrl: null },
          body,
          createdAt: "2026-01-02T00:00:00Z",
        },
      ],
      HEAD,
    ),
    ...overrides,
  } satisfies LivePullRequest;
}
const liveOf = (entries: Record<string, LivePullRequest>) =>
  new Map(Object.entries(entries).map(([key, value]) => [`github.com/${key}`, value]));
const steps = (pile: ReturnType<typeof buildPile>) =>
  [...pile.yours, ...pile.agents].flatMap(({ pullRequests }) =>
    pullRequests.map(({ status }) => status!.steps),
  );

describe("buildPile", () => {
  it("counts a shared PR once, with the newest snapshot and the creating thread", () => {
    const creator = thread("creator", {
      pullRequests: [link("Org/App", 1, { source: "created" })],
    });
    const other = thread("other", {
      pullRequests: [
        link("org/app", 1, {}, { syncedAt: "2026-01-04T00:00:00Z", checksState: "failing" }),
      ],
    });
    const pile = buildPile([creator, other], new Map());
    expect(pile.openCount).toBe(1);
    expect(pile.unread[0]!.pullRequests[0]).toMatchObject({ thread: creator, author: "claude" });
  });

  it("drops a PR whose newest snapshot is merged", () => {
    const stale = thread("a", { pullRequests: [link("o/r", 1)] });
    const fresh = thread("b", {
      pullRequests: [link("o/r", 1, {}, { state: "merged", syncedAt: "2026-01-04T00:00:00Z" })],
    });
    expect(buildPile([stale, fresh], new Map()).openCount).toBe(0);
  });

  it("waits for you only once checks and both other models are done", () => {
    const pullRequests = [1, 2, 3, 4, 5].map((number) =>
      link("o/r", number, { source: "created" }),
    );
    const pile = buildPile(
      [thread("owner", { pullRequests })],
      new Map(),
      liveOf({
        "o/r#1": read(),
        "o/r#2": read({}, { gemini: "none" }),
        "o/r#3": read({ checks: "failing" }),
        "o/r#4": read({}, { codex: "problems" }),
      }),
    );
    expect(numbers(pile.yours)).toEqual([1]);
    expect(numbers(pile.agents).toSorted()).toEqual([2, 3, 4]);
    expect(numbers(pile.unread)).toEqual([5]);
    const status = pile.yours[0]!.pullRequests[0]!.status!;
    expect(status.reviews.map(({ name }) => name)).toEqual(["codex", "gemini"]);
    expect(status.steps).toEqual([{ kind: "approve" }]);
  });

  it("puts what needs fixing before missing reviews, and work under way last", () => {
    const pullRequests = [1, 2, 3].map((number) => link("o/r", number, { source: "created" }));
    const pile = buildPile(
      [thread("owner", { pullRequests })],
      new Map(),
      liveOf({
        "o/r#1": read({ checks: "pending" }),
        "o/r#2": read({}, { gemini: "none" }),
        "o/r#3": read({ checks: "failing" }, { codex: "problems" }),
      }),
    );
    expect(numbers(pile.agents)).toEqual([3, 2, 1]);
    expect(pile.agents.map((row) => agentWork(row.pullRequests[0]!))).toEqual([
      "fix",
      "review",
      "progress",
    ]);
  });

  it("lists every step in the order it has to happen", () => {
    const owner = thread("owner", { pullRequests: [link("o/r", 1, { source: "created" })] });
    const pile = buildPile(
      [owner],
      new Map(),
      liveOf({ "o/r#1": read({ checks: "failing" }, { codex: "problems", gemini: "none" }) }),
    );
    expect(steps(pile)).toEqual([
      [
        { kind: "failing" },
        { kind: "problems", reviewer: "codex" },
        { kind: "review", reviewer: "gemini" },
        { kind: "approve" },
      ],
    ]);
  });

  it("never calls a PR ready when its discussion could not be read in full", () => {
    const owner = thread("owner", { pullRequests: [link("o/r", 1, { source: "created" })] });
    const pile = buildPile([owner], new Map(), liveOf({ "o/r#1": read({ incomplete: true }) }));
    expect(numbers(pile.yours)).toEqual([1]);
    expect(steps(pile)).toEqual([[{ kind: "incomplete" }, { kind: "approve" }]]);
  });

  it("offers no decision on a held PR whose discussion could not be read in full", () => {
    const owner = thread("owner", { pullRequests: [link("o/r", 1, { source: "created" })] });
    const action = (incomplete: boolean) => {
      const { gate } = read();
      const held = { ...gate, human: { decision: "hold" as const, by: SETTINGS.githubLogins[0]! } };
      const pile = buildPile(
        [owner],
        new Map(),
        liveOf({ "o/r#1": read({ incomplete, gate: held }) }),
      );
      return personAction(pile.yours[0]!.pullRequests[0]!);
    };
    expect(action(false)).toBe("decide");
    expect(action(true)).toBe("read");
  });

  it("asks all three models when nothing says who wrote it", () => {
    const owner = thread("owner", { pullRequests: [link("o/r", 1)] });
    const pile = buildPile([owner], new Map(), liveOf({ "o/r#1": read() }));
    expect(steps(pile)[0]![0]).toEqual({ kind: "review", reviewer: "claude" });
  });

  it("drops a PR GitHub says is merged, even while the snapshot says open", () => {
    const owner = thread("owner", { pullRequests: [link("o/r", 1)] });
    const pile = buildPile([owner], new Map(), liveOf({ "o/r#1": read({ state: "merged" }) }));
    expect(pile.openCount).toBe(0);
  });

  it("takes the newest report from any thread, and never guesses between two owners", () => {
    const owner = thread("owner", {
      pullRequests: [link("o/r", 1), link("a/x", 2), link("b/x", 2)],
    });
    const digest = thread("digest");
    const pile = buildPile(
      [owner, digest],
      reportsOf(
        [owner, report([rank("r", 1, "low")], 1)],
        [digest, report([rank("r", 1, "high"), rank("x", 2, "low")], 2)],
      ),
    );
    const risks = pile.unread.flatMap((row) => row.pullRequests.map(({ risk }) => risk));
    expect(risks.toSorted()).toEqual(["high", null, null]);
  });

  it("holds a PR stacked on another open one", () => {
    const layers = [1, 2].map((number) => ({ number, headBranch: "b", state: "open" }));
    const owner = thread("owner", {
      pullRequests: [link("o/r", 2, { source: "created", stack: { layers } })],
    });
    const pile = buildPile([owner], new Map(), liveOf({ "o/r#2": read() }));
    expect(steps(pile)).toEqual([[{ kind: "stacked" }, { kind: "approve" }]]);
  });

  it("joins the same title across repos, but not within one", () => {
    const title = { title: "Update docs" };
    const owner = thread("owner", {
      pullRequests: [link("o/a", 1, {}, title), link("o/b", 2, {}, { title: "update  docs!" })],
    });
    expect(buildPile([owner], new Map()).unread).toMatchObject([{ repositoryCount: 2 }]);
    const same = thread("same", {
      pullRequests: [link("o/a", 1, {}, title), link("o/a", 2, {}, title)],
    });
    expect(buildPile([same], new Map()).unread).toHaveLength(2);
  });

  it("puts pending requests first, keeps every question, and drops answered ones", () => {
    const asks = thread("asks");
    const approval = thread("approval", { hasPendingApprovals: true });
    const answered = thread("answered", { latestUserMessageAt: "2026-01-05T00:00:00Z" });
    const pile = buildPile(
      [asks, approval, answered],
      reportsOf([asks, report([], 1, ["a", "b", "c", "d"])], [answered, report([], 1, ["old"])]),
    );
    expect(pile.questions.map((entry) => entry.thread.id)).toEqual(["approval", "asks"]);
    expect(pile.questions[1]!.items.map(({ text }) => text)).toEqual(["a", "b", "c", "d"]);
    expect(pile.questionCount).toBe(5);
  });
});

describe("questions about finished PRs", () => {
  const merged = { state: "merged" };
  const owner = thread("owner", {
    pullRequests: [
      link("Org/ios", 1, {}, merged),
      link("Org/ios", 2, {}, { state: "closed" }),
      link("Org/ios", 3),
      link("Org/web", 1, {}, merged),
    ],
  });
  const ask = (...questions: string[]) =>
    buildPile([owner], reportsOf([owner, report([], 1, questions)]));

  it("hides a question once every PR in it is merged or closed", () => {
    const pile = ask(
      "Merge ios#1?",
      "OK to merge ios #1 and #2?",
      "See https://x.y/Org/ios/pull/1",
    );
    expect(pile.questions).toEqual([]);
    expect(pile.finishedQuestions).toHaveLength(3);
  });

  it("keeps a question with an open PR, and says which ones are done", () => {
    expect(ask("Merge ios#1 before ios#3?").questions[0]!.items).toEqual([
      { text: "Merge ios#1 before ios#3?", finished: ["ios #1"] },
    ]);
  });

  it("asks GitHub about PRs no thread links, and hides the question once they are merged", () => {
    const question = "Merge ios#40 before #41?";
    const reports = reportsOf([owner, report([], 1, [question])]);
    const targets = mentionedPullRequests([owner], reports, new Map());
    expect(targets.map(({ key }) => key)).toEqual([
      "github.com/org/ios#40",
      "github.com/org/ios#41",
    ]);
    const one = liveOf({ "org/ios#40": read({ state: "merged" }) });
    expect(buildPile([owner], reports, one).questions[0]!.items[0]!.finished).toEqual(["ios #40"]);
    const both = new Map([...one, ...liveOf({ "org/ios#41": read({ state: "closed" }) })]);
    expect(buildPile([owner], reports, both).finishedQuestions).toEqual([
      { text: question, thread: owner },
    ]);
    expect(mentionedPullRequests([owner], reports, both)).toEqual([]);
  });

  it("keeps anything it cannot match for certain", () => {
    const kept = ["Which colour do you want?", "Merge #1?", "Merge ios#99?", "Merge games#1?"];
    expect(ask(...kept.slice(0, 3)).questions[0]!.items.map(({ text }) => text)).toEqual(
      kept.slice(0, 3),
    );
    expect(ask(kept[3]!).finishedQuestions).toEqual([]);
  });
});

describe("goals", () => {
  const speed = { id: "speed", name: "Android speed" };
  const goals = (threads: PileThread[], live = {}, reports = new Map<string, PileReport>()) =>
    buildPile(threads, reports, liveOf(live)).goals;

  it("adds up a group's PRs, and counts a shared one in its owner's goal only", () => {
    const owner = thread("owner", {
      group: speed,
      settledAt: "2026-01-06T00:00:00Z",
      pullRequests: [
        link("o/r", 1, { source: "created" }),
        link("o/r", 2, {}, { state: "merged" }),
        link("o/r", 3, {}, { state: "closed" }),
      ],
    });
    const other = thread("other", {
      group: { id: "other", name: "Other" },
      updatedAt: "2026-01-09T00:00:00Z",
      pullRequests: [link("o/r", 1)],
    });
    const found = goals([other, owner], { "o/r#1": read() });
    expect(found.map(({ name, openCount, mergedCount }) => [name, openCount, mergedCount])).toEqual(
      [
        ["Android speed", 1, 1],
        ["Other", 0, 0],
      ],
    );
    expect(found[0]!.pullRequests.map(({ state }) => state)).toEqual(["yours", "merged"]);
    expect(found[0]!.next).toMatchObject({ kind: "pull-request", pullRequest: { number: 1 } });
  });

  it("counts a subagent's PR for the group of the thread above it", () => {
    const parent = thread("parent", { group: speed });
    const child = thread("child", {
      lineage: {
        parentThreadId: "parent",
        relationshipToParent: "subagent",
        rootThreadId: "parent",
      },
      pullRequests: [link("o/r", 1, { source: "created" })],
    });
    expect(goals([parent, child])).toMatchObject([{ openCount: 1 }]);
  });

  it("leaves out a group whose work is all merged and settled, and leads with a question", () => {
    const settled = { settledAt: "2026-01-06T00:00:00Z" };
    const done = thread("done", {
      group: { id: "done", name: "Done" },
      ...settled,
      pullRequests: [link("o/r", 2, {}, { state: "merged" })],
    });
    const asks = thread("asks", { group: speed });
    const quiet = thread("quiet", { group: { id: "quiet", name: "Quiet" } });
    const reports = reportsOf([asks, report([], 1, ["Which phone?"])]);
    expect(goals([quiet, done, asks], {}, reports)).toMatchObject([
      { name: "Android speed", questionCount: 1, next: { kind: "question" } },
      { name: "Quiet", next: null },
    ]);
  });
});

describe("searchPile", () => {
  it("finds PRs and questions by repo, number, machine or words, in any order", () => {
    const ios = thread("Upload recovery", {
      pullRequests: [link("Org/ios", 5, { source: "created" }), link("Org/web", 6)],
    });
    const storage = thread("Storage cleanup", { environmentId: "atlas" });
    const pile = buildPile(
      [ios, storage],
      reportsOf([storage, report([], 1, ["Keep failed uploads for seven days?"])]),
      liveOf({ "org/ios#5": read() }),
    );
    const find = (query: string) => {
      const found = searchPile(pile, query, ({ environmentId }) => environmentId);
      return [...numbers([...found.yours, ...found.agents, ...found.unread]), found.questionCount];
    };
    expect(find("ios #5")).toEqual([5, 0]);
    expect(find("ios#5")).toEqual([5, 0]);
    expect(find("recovery")).toEqual([5, 6, 0]);
    expect(find("days ATLAS")).toEqual([1]);
    expect(find("nothing like it")).toEqual([0]);
  });
});

describe("pileChanges", () => {
  it("does not call a PR finished just because its row is gone", () => {
    const owner = thread("owner", { pullRequests: [link("o/r", 1)] });
    const before = snapshotPile(buildPile([owner], new Map()), 1);
    const gone = buildPile([], new Map());
    const changes = pileChanges(before, snapshotPile(gone, 2), gone.finishedPullRequests);
    expect(changes.finished).toEqual([]);
  });

  it("counts the same question from two threads as two", () => {
    const [first, second] = [thread("first"), thread("second")];
    const ask = report([], 1, ["OK to merge?"]);
    const before = snapshotPile(buildPile([first], reportsOf([first, ask])), 1);
    const both = buildPile([first, second], reportsOf([first, ask], [second, ask]));
    expect(pileChanges(before, snapshotPile(both, 2), new Set()).newQuestions).toEqual([
      { title: "second", count: 1 },
    ]);
  });

  it("names what finished, what came to you, what broke and what is new", () => {
    const created = (number: number) => link("o/r", number, { source: "created" });
    const snapshot = (reads: Record<string, LivePullRequest>, asks: string[], list: number[]) => {
      const owner = thread("owner", { pullRequests: list.map(created) });
      return snapshotPile(
        buildPile([owner], reportsOf([owner, report([], 1, asks)]), liveOf(reads)),
        1,
      );
    };
    const before = snapshot(
      { "o/r#1": read(), "o/r#2": read({}, { gemini: "none" }), "o/r#3": read() },
      ["Old?"],
      [1, 2, 3, 5],
    );
    const after = snapshot(
      {
        "o/r#1": read({ state: "merged" }),
        "o/r#2": read(),
        "o/r#3": read({ checks: "failing" }),
        "o/r#4": read(),
        "o/r#5": read(),
      },
      ["Old?", "New?"],
      [1, 2, 3, 4, 5],
    );
    expect(pileChanges(before, after, new Set(["github.com/o/r#1"]))).toEqual({
      finished: ["r #1"],
      added: ["r #4"],
      nowYours: ["r #2"],
      nowBroken: ["r #3"],
      newQuestions: [{ title: "owner", count: 1 }],
    });
    expect(pileChanges(after, after, new Set())).toMatchObject({
      finished: [],
      added: [],
      newQuestions: [],
    });
  });
});

describe("reportTargets", () => {
  it("skips settled, subagent and old threads, and lists the newest first", () => {
    const completedAt = "2026-01-08T00:00:00Z";
    const targets = reportTargets(
      [
        thread("old", { latestRun: { completedAt: "2025-12-01T00:00:00Z" } }),
        thread("recent", { latestRun: { completedAt } }),
        thread("has-pr", { pullRequests: [link("o/r", 1)], updatedAt: "2026-01-09T00:00:00Z" }),
        thread("settled", { latestRun: { completedAt }, settledAt: completedAt }),
        thread("child", {
          latestRun: { completedAt },
          lineage: { relationshipToParent: "subagent" },
        }),
      ],
      NOW,
    );
    expect(targets.map(({ id }) => id)).toEqual(["has-pr", "recent"]);
  });
});

describe("finalReportMessage", () => {
  it("ignores the active run and streaming text", () => {
    const message = (text: string, writtenAt: number, runId: string, streaming = false) => ({
      role: "assistant" as const,
      text,
      writtenAt,
      runId,
      streaming,
    });
    const messages = [message("report", 1, "a"), message("working", 2, "b")];
    expect(finalReportMessage(messages, "b")?.text).toBe("report");
    expect(finalReportMessage(messages, null)?.text).toBe("working");
    expect(finalReportMessage([message("x", 1, "a", true)], null)).toBeNull();
  });
});
