import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isListedThreadLineage, type ThreadGroup } from "@t3tools/contracts/orchestrationV2";

import {
  modelFamily,
  neededReviews,
  type GateDecision,
  type GateHuman,
  type GateReview,
  type LivePullRequest,
  type Reviewer,
  type ReviewerName,
} from "./gate.logic";
import type { RankedPullRequest, ReportLevel, ThreadReport } from "./threadReport";

export const REPORT_LIMIT = 25;
const RECENT_MS = 7 * 24 * 60 * 60 * 1_000;

export type PileThread = EnvironmentThreadShell;

/** A thread's parsed final report. `report` is null when the thread has none or it failed to load. */
export interface PileReport {
  readonly updatedAt: string;
  /** When the report was written, in epoch milliseconds. */
  readonly writtenAt: number;
  readonly report: ThreadReport | null;
  readonly failed: boolean;
}

/** One thing a pull request waits for. They are listed in the order they have to happen. */
export type Step =
  | {
      readonly kind:
        | "held"
        | "draft"
        | "failing"
        | "conflicts"
        | "behind"
        | "comments"
        | "changes-requested"
        | "checks-running"
        | "checks-unknown"
        | "merge-unknown"
        | "stacked"
        | "incomplete"
        | "approve"
        | "merge";
    }
  | { readonly kind: "problems" | "review"; readonly reviewer: ReviewerName };

export type Light = "good" | "bad" | "busy" | "waiting";

export interface PileStatus {
  readonly checks: Light;
  readonly reviews: ReadonlyArray<GateReview>;
  readonly human: GateHuman | null;
  readonly decision: GateDecision | null;
  readonly steps: ReadonlyArray<Step>;
}

export interface PilePullRequest {
  readonly key: string;
  readonly repository: string;
  readonly number: number;
  readonly url: string;
  readonly title: string;
  readonly label: string;
  readonly change: string | null;
  readonly win: ReportLevel | null;
  readonly risk: ReportLevel | null;
  /** The model that wrote it, or null when nothing says. */
  readonly author: Reviewer | null;
  readonly headSha: string | null;
  /** Null until GitHub has been read. */
  readonly status: PileStatus | null;
  readonly thread: PileThread;
}

/** One row: a single pull request, or the same change opened in several repositories. */
export interface PileRow {
  readonly key: string;
  readonly pullRequests: ReadonlyArray<PilePullRequest>;
  readonly repositoryCount: number;
}

export interface PileQuestions {
  readonly thread: PileThread;
  readonly pending: "approval" | "input" | null;
  readonly items: ReadonlyArray<PileQuestion>;
}

export interface PileQuestion {
  readonly text: string;
  /** Pull requests it mentions that are already merged or closed. */
  readonly finished: ReadonlyArray<string>;
}

export interface Pile {
  readonly openCount: number;
  readonly questionCount: number;
  /** Pull requests whose next step is a person's. */
  readonly yours: ReadonlyArray<PileRow>;
  readonly agents: ReadonlyArray<PileRow>;
  readonly unread: ReadonlyArray<PileRow>;
  readonly questions: ReadonlyArray<PileQuestions>;
  /** Thread groups with something still going on. */
  readonly goals: ReadonlyArray<Goal>;
  /** Questions left out because every pull request they mention is merged or closed. */
  readonly finishedQuestions: ReadonlyArray<FinishedQuestion>;
  /** Keys of the pull requests known to be merged or closed. */
  readonly finishedPullRequests: ReadonlySet<string>;
}

export interface FinishedQuestion {
  readonly text: string;
  readonly thread: PileThread;
}

export type GoalState = "merged" | "yours" | AgentWork | "unread";

export interface GoalPullRequest {
  readonly key: string;
  readonly url: string;
  readonly title: string;
  readonly state: GoalState;
}

/** A T3 thread group, seen as one goal its pull requests add up to. */
export interface Goal {
  readonly id: string;
  readonly name: string;
  readonly icon: ThreadGroup["icon"];
  /** Open ones first, in the pile's order, then merged ones, newest first. */
  readonly pullRequests: ReadonlyArray<GoalPullRequest>;
  readonly openCount: number;
  readonly mergedCount: number;
  readonly questionCount: number;
  /** What the person can do next: a pull request that is theirs, or else a question. */
  readonly next:
    | { readonly kind: "pull-request"; readonly pullRequest: PilePullRequest }
    | { readonly kind: "question"; readonly thread: PileThread }
    | null;
}

export const pileThreadKey = (thread: Pick<PileThread, "environmentId" | "id">) =>
  `${thread.environmentId}:${thread.id}`;

const time = (value: string | null | undefined) => {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? 0 : parsed;
};

const isGone = (thread: PileThread) => thread.archivedAt !== null || thread.deletedAt !== null;
const isTopLevel = (thread: PileThread) =>
  isListedThreadLineage(thread.lineage) && thread.delegatedFrom === null;
export const pullRequestKey = (
  link: Pick<ThreadPullRequestLink, "host" | "repository" | "number">,
) => `${link.host}/${link.repository}#${link.number}`.toLowerCase();

/**
 * The threads whose final report is worth reading, newest first. The page reads the first
 * REPORT_LIMIT by itself, and a sync reads them all.
 */
export function reportTargets<T extends PileThread>(threads: ReadonlyArray<T>, now: number): T[] {
  return threads
    .filter(
      (thread) =>
        !isGone(thread) &&
        isTopLevel(thread) &&
        thread.settledAt === null &&
        thread.settledOverride !== "settled" &&
        (thread.pullRequests.some((link) => link.snapshot?.state === "open") ||
          time(thread.latestRun?.completedAt) > now - RECENT_MS),
    )
    .sort((left, right) => time(right.updatedAt) - time(left.updatedAt));
}

export interface KnownPullRequest {
  readonly key: string;
  readonly link: ThreadPullRequestLink;
  readonly thread: PileThread;
  /** The thread opened it, so its model wrote it. */
  readonly created: boolean;
}

/** One entry per pull request: the newest snapshot, owned by the thread that created it. */
export function knownPullRequests(threads: ReadonlyArray<PileThread>): KnownPullRequest[] {
  const found = new Map<
    string,
    Omit<KnownPullRequest, "created"> & { readonly owner: ThreadPullRequestLink }
  >();
  // A lower score owns the pull request.
  const ownership = (link: ThreadPullRequestLink, thread: PileThread) =>
    (link.source === "created" ? 0 : 2) + (isTopLevel(thread) ? 0 : 1);
  for (const thread of threads) {
    if (isGone(thread)) continue;
    for (const link of thread.pullRequests) {
      if (link.source === "stack-dismissed") continue;
      const key = pullRequestKey(link);
      const held = found.get(key);
      if (!held) {
        found.set(key, { key, link, thread, owner: link });
        continue;
      }
      const newer = time(link.snapshot?.syncedAt) > time(held.link.snapshot?.syncedAt);
      const score = ownership(link, thread) - ownership(held.owner, held.thread);
      const owns = score < 0 || (score === 0 && time(link.linkedAt) > time(held.owner.linkedAt));
      found.set(key, {
        key,
        link: newer ? link : held.link,
        thread: owns ? thread : held.thread,
        owner: owns ? link : held.owner,
      });
    }
  }
  return [...found.values()].map(({ key, link, thread, owner }) => ({
    key,
    link,
    thread,
    created: owner.source === "created",
  }));
}

type LiveReads = ReadonlyMap<string, LivePullRequest>;

/** GitHub's own answer wins over the snapshot, unless the snapshot is newer. */
const stateOf = ({ key, link }: KnownPullRequest, live: LiveReads) => {
  const read = live.get(key);
  return read && read.readAt >= time(link.snapshot?.syncedAt) ? read.state : link.snapshot?.state;
};

const repositoryName = (repository: string) => repository.toLowerCase().split("/").at(-1)!;

/** The newest report's word on each open pull request. */
function rankings(
  open: ReadonlyArray<KnownPullRequest>,
  reports: ReadonlyMap<string, PileReport>,
): Map<string, RankedPullRequest> {
  const ranked = new Map<string, RankedPullRequest>();
  const newestFirst = [...reports.values()].sort((left, right) => right.writtenAt - left.writtenAt);
  for (const { report } of newestFirst) {
    for (const entry of report?.ranked ?? []) {
      const bare = !entry.repository.includes("/");
      const matches = open.filter(
        ({ link }) =>
          link.number === entry.number &&
          (bare
            ? repositoryName(link.repository) === entry.repository
            : link.repository.toLowerCase() === entry.repository),
      );
      // A bare name that fits two owners could rank the wrong pull request as safe.
      if (matches.length !== 1 || ranked.has(matches[0]!.key)) continue;
      ranked.set(matches[0]!.key, entry);
    }
  }
  return ranked;
}

const CHECK_LIGHTS = { passing: "good", failing: "bad", pending: "busy" } as const;

function statusOf(
  link: ThreadPullRequestLink,
  live: LivePullRequest,
  author: Reviewer | null,
): PileStatus {
  const { gate, checks } = live;
  const reviews = neededReviews(gate, author);
  const layers = link.stack?.layers ?? [];
  const position = layers.findIndex((layer) => layer.number === link.number);
  const below = layers.slice(0, Math.max(0, position));
  const plain = (kind: Exclude<Step["kind"], "problems" | "review">, waits: boolean): Step[] =>
    waits ? [{ kind }] : [];
  const approved = gate.human?.decision === "approve";
  const steps: Step[] = [
    ...plain("held", gate.human?.decision === "hold"),
    ...plain("draft", live.isDraft),
    ...plain("failing", checks === "failing"),
    ...plain("conflicts", live.mergeability === "conflicting"),
    ...plain("behind", link.snapshot?.rebaseRequired === true),
    ...reviews.flatMap(({ name, state }): Step[] =>
      state === "problems" ? [{ kind: "problems", reviewer: name }] : [],
    ),
    ...plain(
      "comments",
      live.openComments > 0 && !reviews.some(({ state }) => state === "problems"),
    ),
    ...plain("changes-requested", link.snapshot?.reviewDecision === "changes-requested"),
    ...plain("checks-running", checks === "pending"),
    ...plain("checks-unknown", checks === null),
    ...reviews.flatMap(({ name, state }): Step[] =>
      state === "clear" || state === "problems" ? [] : [{ kind: "review", reviewer: name }],
    ),
    ...plain(
      "stacked",
      below.some((layer) => layer.state === "open"),
    ),
  ];
  // GitHub works this out by itself, so it is only worth showing when nothing else is left.
  steps.push(...plain("merge-unknown", steps.length === 0 && live.mergeability !== "mergeable"));
  steps.push(...plain("incomplete", live.incomplete));
  // Lifting a hold is the approval, so it is not a second step.
  if (gate.human?.decision !== "hold") steps.push({ kind: approved ? "merge" : "approve" });
  return {
    checks: checks === null ? "waiting" : CHECK_LIGHTS[checks],
    reviews,
    human: gate.human,
    decision: gate.decision,
    steps,
  };
}

const YOUR_STEPS: ReadonlySet<string> = new Set(["held", "incomplete", "approve", "merge"]);
const isYours = ({ status }: PilePullRequest) =>
  status !== null && YOUR_STEPS.has(status.steps[0]!.kind);

/** Part of the discussion is unread, so a hold or an objection may be missing. */
export const isIncomplete = ({ status }: PilePullRequest) =>
  status?.steps.some(({ kind }) => kind === "incomplete") === true;

/** What a person's main button does here, or null when it is not their turn. */
export function personAction(pullRequest: PilePullRequest): "decide" | "read" | "merge" | null {
  if (!isYours(pullRequest)) return null;
  // Nobody decides on a discussion they could not see in full, a hold included.
  if (isIncomplete(pullRequest)) return "read";
  return pullRequest.status!.steps[0]!.kind === "merge" ? "merge" : "decide";
}

export type AgentWork = "fix" | "review" | "progress";
const FIX_STEPS: ReadonlySet<string> = new Set([
  "failing",
  "conflicts",
  "behind",
  "problems",
  "comments",
  "changes-requested",
]);

/** What an agent has to do next, judged by the first step alone so each PR counts once. */
export function agentWork({ status }: PilePullRequest): AgentWork {
  const first = status?.steps[0]?.kind ?? "";
  if (FIX_STEPS.has(first)) return "fix";
  const unasked = status?.reviews.some(({ state }) => state === "missing" || state === "outdated");
  return first === "review" && unasked ? "review" : "progress";
}

/** Decisions before merges before the rest, and problems before work already under way. */
const URGENCY = ["approve", "merge", "held", "incomplete", "fix", "review", "progress"];
const urgency = (pullRequest: PilePullRequest) =>
  URGENCY.indexOf(
    isYours(pullRequest) ? pullRequest.status!.steps[0]!.kind : agentWork(pullRequest),
  );

const normalisedTitle = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function toRows(pullRequests: ReadonlyArray<PilePullRequest>): PileRow[] {
  const byTitle = new Map<string, PilePullRequest[]>();
  for (const pullRequest of pullRequests) {
    const title = normalisedTitle(pullRequest.title) || pullRequest.key;
    const group = byTitle.get(title);
    if (group) group.push(pullRequest);
    else byTitle.set(title, [pullRequest]);
  }
  return [...byTitle.values()].flatMap((group): PileRow[] => {
    const repositoryCount = new Set(group.map(({ repository }) => repository.toLowerCase())).size;
    if (repositoryCount > 1) return [{ key: group[0]!.key, pullRequests: group, repositoryCount }];
    return group.map((pullRequest) => ({
      key: pullRequest.key,
      pullRequests: [pullRequest],
      repositoryCount: 1,
    }));
  });
}

const WIN_ORDER = { high: 0, medium: 1, low: 2 } as const;
const winOrder = (pullRequest: PilePullRequest) =>
  pullRequest.win === null ? 3 : WIN_ORDER[pullRequest.win];

function pendingKind(thread: PileThread): PileQuestions["pending"] {
  if (thread.hasPendingApprovals) return "approval";
  return thread.hasPendingUserInput ? "input" : null;
}

const MENTION = /(?:\/([\w.-]+)\/pull\/|(?:^|[^\w#&/])([\w.-]*?)(\s?)#)(\d+)\b/gu;

interface Repository {
  readonly host: string;
  readonly repository: string;
}

/** Repositories by short name. A name two owners share is left out, so it never matches. */
function repositoriesByName(known: ReadonlyArray<KnownPullRequest>): Map<string, Repository> {
  const found = new Map<string, Repository | null>();
  for (const { link } of known) {
    const name = repositoryName(link.repository);
    const held = found.get(name);
    if (held === undefined) found.set(name, link);
    else if (held?.repository.toLowerCase() !== link.repository.toLowerCase())
      found.set(name, null);
  }
  return new Map([...found].flatMap(([name, value]) => (value ? [[name, value] as const] : [])));
}

/** The pull requests a question mentions, in order. Null stands for one that fits none for sure. */
function mentionsIn(
  question: string,
  thread: PileThread,
  known: ReadonlyArray<KnownPullRequest>,
  repositories: ReadonlyMap<string, Repository>,
): Array<(Repository & { readonly number: number }) | null> {
  const own = new Set(thread.pullRequests.map(pullRequestKey));
  let last: Repository | null = null;
  return [...question.matchAll(MENTION)].map(([, fromUrl, fromText, space, digits]) => {
    const number = Number(digits);
    const name = (fromUrl ?? fromText ?? "").toLowerCase();
    const named = repositories.get(name);
    if (named) {
      last = named;
      return { host: named.host, repository: named.repository, number };
    }
    // In "ios#1" the name is the repository. In "and #1" it is only the word before.
    if (fromUrl !== undefined || (name !== "" && space === "")) return null;
    const sameNumber = known.filter(({ link }) => link.number === number);
    const mine = sameNumber.filter(({ key }) => own.has(key));
    // "ios #1 before #2" means ios both times, unless this thread has a #2 of its own.
    if (mine.length === 1) return mine[0]!.link;
    if (last) return { host: last.host, repository: last.repository, number };
    return sameNumber.length === 1 ? sameNumber[0]!.link : null;
  });
}

/**
 * Pull requests that open questions mention but no thread links, so their state is only known
 * by asking GitHub. Those already found merged or closed are left out.
 */
export function mentionedPullRequests(
  threads: ReadonlyArray<PileThread>,
  reports: ReadonlyMap<string, PileReport>,
  live: LiveReads,
): KnownPullRequest[] {
  const known = knownPullRequests(threads);
  const repositories = repositoriesByName(known);
  const linked = new Set(known.map(({ key }) => key));
  const found = new Map<string, KnownPullRequest>();
  for (const thread of threads) {
    if (isGone(thread)) continue;
    for (const question of openNeeds(thread, reports)) {
      for (const mention of mentionsIn(question, thread, known, repositories)) {
        if (mention === null) continue;
        const key = pullRequestKey(mention);
        const state = live.get(key)?.state;
        if (linked.has(key) || state === "merged" || state === "closed") continue;
        const { host, repository, number } = mention;
        const link: ThreadPullRequestLink = {
          host,
          repository,
          number,
          url: `https://${host}/${repository}/pull/${number}`,
          source: "manual",
          linkedAt: thread.updatedAt,
          snapshot: null,
          stack: null,
        };
        found.set(key, { key, link, thread, created: false });
      }
    }
  }
  return [...found.values()];
}

/**
 * What the pull requests in a question have come to. `done` means every one it mentions is
 * merged or closed. A mention that fits none for sure counts as still open.
 */
function readQuestion(
  question: string,
  mentions: ReturnType<typeof mentionsIn>,
  known: ReadonlyArray<KnownPullRequest>,
  live: LiveReads,
): PileQuestion & { readonly done: boolean } {
  const finished = mentions.flatMap((mention) => {
    if (mention === null) return [];
    const key = pullRequestKey(mention);
    const linked = known.find((entry) => entry.key === key);
    const state = linked ? stateOf(linked, live) : live.get(key)?.state;
    return state === "merged" || state === "closed"
      ? [`${mention.repository.split("/").at(-1)!} #${mention.number}`]
      : [];
  });
  return {
    text: question,
    finished: [...new Set(finished)],
    done: mentions.length > 0 && finished.length === mentions.length,
  };
}

/** What the thread's report still asks for. */
function openNeeds(
  thread: PileThread,
  reports: ReadonlyMap<string, PileReport>,
): ReadonlyArray<string> {
  const entry = reports.get(pileThreadKey(thread));
  // A message the user sent after the report has most likely answered it; a wake has not.
  const answered =
    entry !== undefined &&
    time(thread.latestUserAuthoredMessageAt ?? thread.latestUserMessageAt) > entry.writtenAt;
  const settled = thread.settledAt !== null || thread.settledOverride === "settled";
  return answered || settled ? [] : (entry?.report?.needsYou ?? []);
}

function questionsOf(
  threads: ReadonlyArray<PileThread>,
  reports: ReadonlyMap<string, PileReport>,
  known: ReadonlyArray<KnownPullRequest>,
  live: LiveReads,
): { readonly questions: PileQuestions[]; readonly finished: FinishedQuestion[] } {
  const finished: FinishedQuestion[] = [];
  const repositories = repositoriesByName(known);
  const questions = threads.flatMap((thread): PileQuestions[] => {
    if (isGone(thread)) return [];
    const pending = pendingKind(thread);
    const items = openNeeds(thread, reports)
      .map((question) =>
        readQuestion(question, mentionsIn(question, thread, known, repositories), known, live),
      )
      .flatMap(({ done, ...question }) => {
        if (done) finished.push({ text: question.text, thread });
        return done ? [] : [question];
      });
    return pending === null && items.length === 0 ? [] : [{ thread, pending, items }];
  });
  questions.sort(
    (left, right) =>
      Number(left.pending === null) - Number(right.pending === null) ||
      time(right.thread.updatedAt) - time(left.thread.updatedAt),
  );
  return { questions, finished };
}

const countQuestions = (questions: ReadonlyArray<PileQuestions>) =>
  questions.reduce(
    (total, { pending, items }) => total + (pending === null ? 0 : 1) + items.length,
    0,
  );

/** Goals with an open pull request, a question or an unsettled thread; the person's turn first. */
function goalsOf(
  threads: ReadonlyArray<PileThread>,
  known: ReadonlyArray<KnownPullRequest>,
  live: LiveReads,
  open: ReadonlyArray<PilePullRequest>,
  questions: ReadonlyArray<PileQuestions>,
): Goal[] {
  const byKey = new Map(threads.map((thread) => [pileThreadKey(thread), thread]));
  // Subagents and delegated tasks join no group, so their work counts for the thread above them.
  const groupOf = (thread: PileThread): ThreadGroup | null => {
    let current: PileThread | undefined = thread;
    for (let depth = 0; current && depth < 10; depth += 1) {
      if (current.group) return current.group;
      const parent: string | null = isTopLevel(current) ? null : current.lineage.parentThreadId;
      current = parent === null ? undefined : byKey.get(`${current.environmentId}:${parent}`);
    }
    return null;
  };
  const newestFirst = threads
    .filter((thread) => !isGone(thread))
    .sort((left, right) => time(right.updatedAt) - time(left.updatedAt));
  const groups = new Map<string, ThreadGroup>();
  const active = new Set<string>();
  /** The group of the newest grouped thread that links a pull request. */
  const linkedFrom = new Map<string, string>();
  for (const thread of newestFirst) {
    const group = groupOf(thread);
    if (group === null) continue;
    if (!groups.has(group.id)) groups.set(group.id, group);
    if (isTopLevel(thread) && thread.settledAt === null && thread.settledOverride !== "settled")
      active.add(group.id);
    for (const link of thread.pullRequests) {
      const key = pullRequestKey(link);
      if (link.source !== "stack-dismissed" && !linkedFrom.has(key)) linkedFrom.set(key, group.id);
    }
  }
  // One goal per pull request, or two goals would both count it.
  const goalOf = new Map(
    known.map(({ key, thread }) => [key, groupOf(thread)?.id ?? linkedFrom.get(key)]),
  );
  const merged = known
    .filter((entry) => stateOf(entry, live) === "merged")
    .sort(
      (left, right) => time(right.link.snapshot?.mergedAt) - time(left.link.snapshot?.mergedAt),
    );
  return [...groups.values()]
    .flatMap(({ id, name, icon }): Goal[] => {
      const mine = open.filter(({ key }) => goalOf.get(key) === id);
      const done = merged.filter(({ key }) => goalOf.get(key) === id);
      const asked = questions.filter(({ thread }) => groupOf(thread)?.id === id);
      if (mine.length === 0 && asked.length === 0 && !active.has(id)) return [];
      const yours = mine.find(isYours);
      return [
        {
          id,
          name,
          icon,
          pullRequests: [
            ...mine.map((pullRequest): GoalPullRequest => ({
              key: pullRequest.key,
              url: pullRequest.url,
              title: pullRequest.label,
              state: isYours(pullRequest)
                ? "yours"
                : pullRequest.status === null
                  ? "unread"
                  : agentWork(pullRequest),
            })),
            ...done.map(({ key, link }): GoalPullRequest => ({
              key,
              url: link.url,
              title: link.snapshot?.title ?? `#${link.number}`,
              state: "merged",
            })),
          ],
          openCount: mine.length,
          mergedCount: done.length,
          questionCount: countQuestions(asked),
          next: yours
            ? { kind: "pull-request", pullRequest: yours }
            : asked[0]
              ? { kind: "question", thread: asked[0].thread }
              : null,
        },
      ];
    })
    .sort(
      (left, right) =>
        Number(left.next === null) - Number(right.next === null) ||
        Number(left.openCount === 0) - Number(right.openCount === 0),
    );
}

export function buildPile(
  threads: ReadonlyArray<PileThread>,
  reports: ReadonlyMap<string, PileReport>,
  live: LiveReads = new Map(),
): Pile {
  const known = knownPullRequests(threads);
  const open = known.filter((entry) => stateOf(entry, live) === "open");
  const ranked = rankings(open, reports);
  const pullRequests = open.map(({ key, link, thread, created }): PilePullRequest => {
    const entry = ranked.get(key);
    const read = live.get(key);
    const author = read?.gate.author ?? (created ? modelFamily(thread.modelSelection) : null);
    const title = link.snapshot?.title ?? `#${link.number}`;
    return {
      key,
      repository: link.repository,
      number: link.number,
      url: link.url,
      title,
      label: entry?.label ?? title,
      change: entry?.change ?? null,
      win: entry?.win ?? null,
      risk: entry?.risk ?? null,
      author,
      headSha: read?.headSha ?? null,
      status: read ? statusOf(link, read, author) : null,
      thread,
    };
  });
  // Then the fewest steps left, so what is nearly done gets finished.
  const nearest = (left: PilePullRequest, right: PilePullRequest) =>
    urgency(left) - urgency(right) ||
    (left.status?.steps.length ?? 0) - (right.status?.steps.length ?? 0) ||
    winOrder(left) - winOrder(right) ||
    left.repository.localeCompare(right.repository) ||
    left.number - right.number;
  const rows = (keep: (pullRequest: PilePullRequest) => boolean) =>
    toRows(pullRequests.filter(keep).sort(nearest));
  const { questions, finished } = questionsOf(threads, reports, known, live);
  const goals = goalsOf(threads, known, live, [...pullRequests].sort(nearest), questions);
  return {
    openCount: open.length,
    questionCount: countQuestions(questions),
    yours: rows(isYours),
    agents: rows((pullRequest) => pullRequest.status !== null && !isYours(pullRequest)),
    unread: rows(({ status }) => status === null),
    questions,
    goals,
    finishedQuestions: finished,
    finishedPullRequests: new Set(
      known
        .filter((entry) => ["merged", "closed"].includes(stateOf(entry, live) ?? ""))
        .map(({ key }) => key),
    ),
  };
}

/** Keeps the rows that contain every word of the search, folded ones included. */
export function searchPile(
  pile: Pile,
  query: string,
  machineOf: (thread: PileThread) => string,
): Pile {
  const words = query.toLowerCase().split(/\s+/u).filter(Boolean);
  const matches = (thread: PileThread, ...parts: ReadonlyArray<string>) => {
    const text = [thread.title, thread.group?.name, machineOf(thread), ...parts]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const rows = (list: ReadonlyArray<PileRow>) =>
    list.flatMap((row) => {
      const pullRequests = row.pullRequests.filter(({ thread, repository, number, title, label }) =>
        matches(
          thread,
          repository,
          `${repositoryName(repository)}#${number} #${number}`,
          title,
          label,
        ),
      );
      return pullRequests.length > 0 ? [{ ...row, pullRequests }] : [];
    });
  const questions = pile.questions.filter(({ thread, items }) =>
    matches(thread, ...items.map(({ text }) => text)),
  );
  return {
    ...pile,
    yours: rows(pile.yours),
    agents: rows(pile.agents),
    unread: rows(pile.unread),
    questions,
    questionCount: countQuestions(questions),
    finishedQuestions: pile.finishedQuestions.filter(({ thread, text }) => matches(thread, text)),
  };
}

/** What the pile looked like at the last sync, small enough to keep in the browser. */
export interface PileSnapshot {
  readonly at: number;
  readonly pullRequests: Readonly<Record<string, { readonly name: string; readonly step: string }>>;
  /** Each question's thread title, by thread and wording: two threads may ask the same thing. */
  readonly questions: Readonly<Record<string, string>>;
}

export interface PileChanges {
  readonly finished: ReadonlyArray<string>;
  readonly added: ReadonlyArray<string>;
  readonly nowYours: ReadonlyArray<string>;
  readonly nowBroken: ReadonlyArray<string>;
  /** Where the new questions are, by thread title. */
  readonly newQuestions: ReadonlyArray<{ readonly title: string; readonly count: number }>;
}

const BROKEN_STEPS = new Set(["failing", "conflicts", "problems"]);

export function snapshotPile(pile: Pile, at = Date.now()): PileSnapshot {
  const pullRequests = [pile.yours, pile.agents, pile.unread].flatMap((rows) =>
    rows.flatMap((row) => row.pullRequests),
  );
  return {
    at,
    pullRequests: Object.fromEntries(
      pullRequests.map(({ key, repository, number, status }) => [
        key,
        {
          name: `${repository.split("/").at(-1)!} #${number}`,
          step: status?.steps[0]?.kind ?? "unread",
        },
      ]),
    ),
    questions: Object.fromEntries(
      pile.questions.flatMap(({ thread, pending, items }) =>
        [...(pending === null ? [] : [`(${pending})`]), ...items.map(({ text }) => text)].map(
          (question) => [`${pileThreadKey(thread)} ${question}`, thread.title],
        ),
      ),
    ),
  };
}

/** `finished` holds what is known to be merged or closed: a missing row alone proves nothing. */
export function pileChanges(
  before: PileSnapshot,
  after: PileSnapshot,
  finished: ReadonlySet<string>,
): PileChanges {
  const was = before.pullRequests;
  const now = Object.entries(after.pullRequests);
  const moved = (into: ReadonlySet<string>) =>
    now
      // One nobody had read before did not change, it was only read. A new one is listed as new.
      .filter(([key, { step }]) => {
        const earlier = was[key]?.step ?? "unread";
        return into.has(step) && earlier !== "unread" && !into.has(earlier);
      })
      .map(([, { name }]) => name);
  const newQuestions = new Map<string, number>();
  for (const [key, title] of Object.entries(after.questions))
    if (!(key in before.questions)) newQuestions.set(title, (newQuestions.get(title) ?? 0) + 1);
  return {
    finished: Object.entries(was)
      .filter(([key]) => finished.has(key))
      .map(([, { name }]) => name),
    added: now.filter(([key]) => !(key in was)).map(([, { name }]) => name),
    nowYours: moved(YOUR_STEPS),
    nowBroken: moved(BROKEN_STEPS),
    newQuestions: [...newQuestions].map(([title, count]) => ({ title, count })),
  };
}

export interface ReportMessage {
  readonly role: "user" | "assistant" | "system";
  readonly text: string;
  readonly streaming: boolean;
  readonly runId: string | null;
  readonly writtenAt: number;
}

/** The newest finished assistant message, ignoring progress notes from a run still going. */
export function finalReportMessage<M extends ReportMessage>(
  messages: ReadonlyArray<M>,
  activeRunId: string | null,
): M | null {
  return messages.reduce<M | null>(
    (newest, message) =>
      message.role === "assistant" &&
      !message.streaming &&
      message.text.trim() !== "" &&
      (activeRunId === null || message.runId !== activeRunId) &&
      (newest === null || message.writtenAt >= newest.writtenAt)
        ? message
        : newest,
    null,
  );
}
