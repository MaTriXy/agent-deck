import { ClockIcon, SearchIcon } from "lucide-react";
import { T, part, plural, useGT } from "gt-react";
import * as Schema from "effect/Schema";
import { Children, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { RelativeTime } from "../components/RelativeTime";
import { Button } from "../components/ui/button";
import { Collapsible, CollapsiblePanel } from "../components/ui/collapsible";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../components/ui/input-group";
import { MenuItem } from "../components/ui/menu";
import { RefreshIcon } from "../components/ui/refresh-icon";
import { SidebarInset } from "../components/ui/sidebar";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbText,
} from "../components/WorkspaceBreadcrumb";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useAllEnvironmentShellsBootstrapped, useQuietThreadShells } from "../state/entities";
import { useEnvironments } from "../state/environments";
import { GoalRow } from "./GoalsSection";
import { setKept, takeReturn, useKept } from "./keptState";
import { MachineMark } from "./MachineTint";
import {
  agentWork,
  buildPile,
  knownPullRequests,
  mentionedPullRequests,
  pileChanges,
  pileThreadKey,
  REPORT_LIMIT,
  reportTargets,
  searchPile,
  snapshotPile,
  type FinishedQuestion,
  type Pile,
  type PileChanges,
  type PilePullRequest,
  type PileQuestions,
  type PileRow,
  type PileThread,
} from "./pile.logic";
import { UPDATE_REQUEST } from "./pileActions";
import { usePileLive } from "./pileLive";
import { usePileReports } from "./pileReports";
import { MODEL_NAMES, Steps, TrialNote, VISIBLE_STEPS } from "./PileStatus";
import {
  FoldTrigger,
  MainButton,
  OpenThread,
  PullRequestEvidence,
  PullRequestLink,
  PullRequestMenu,
  RequestSent,
  ROW,
  RowLayout,
  RowMenu,
  ThreadLink,
  useRowTools,
  type RowTools,
} from "./PullRequestParts";
import type { ThreadReport } from "./threadReport";
import { isActive, resolveState, withoutCatchLabel } from "./tldr.logic";

const LastSync = Schema.NullOr(
  Schema.Struct({
    at: Schema.Finite,
    /** False when some threads or pull requests could not be read. */
    complete: Schema.Boolean,
    pullRequests: Schema.Record(
      Schema.String,
      Schema.Struct({ name: Schema.String, step: Schema.String }),
    ),
    questions: Schema.Record(Schema.String, Schema.String),
  }),
);

interface PileTools extends RowTools {
  /** What the thread's last report said. */
  readonly report: (thread: PileThread) => ThreadReport | null;
  /** The goal this is the last open pull request of. */
  readonly lastIn: (pullRequest: PilePullRequest) => string | null;
}

interface Progress {
  readonly phase: "threads" | "pull-requests";
  readonly done: number;
  readonly total: number;
}

type SectionId = "goals" | "yours" | "questions" | "unread" | "agents" | "hidden";

/** One goal says no more than the pile itself. */
const MIN_GOALS = 2;
/** With this many rows it is quicker to search than to scroll. */
const SEARCH_FROM = 8;
/** A little longer than the panel animation. */
const SECTION_OPENS_MS = 250;
/** Rows a section shows before "Show more". */
const PREVIEW_ROWS = 5;
const countIn = (rows: ReadonlyArray<PileRow>) =>
  rows.reduce((total, row) => total + row.pullRequests.length, 0);

export function PilePage() {
  const gt = useGT();
  const threads = useQuietThreadShells();
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const { environments } = useEnvironments();
  const [openedAt] = useState(() => Date.now());

  const connected = new Set(
    environments
      .filter(({ connection }) => connection.phase === "connected")
      .map(({ environmentId }) => environmentId),
  );
  const withReports = reportTargets(threads, openedAt).filter(({ environmentId }) =>
    connected.has(environmentId),
  );
  const targets = withReports.slice(0, REPORT_LIMIT);
  const { reports, refresh } = usePileReports(targets);
  const openLinks = knownPullRequests(threads).filter(
    ({ link, thread }) => link.snapshot?.state === "open" && connected.has(thread.environmentId),
  );
  const pileLive = usePileLive();
  const { live, reading: readingPullRequests, failed, read, sync } = pileLive;
  const mentioned = (from: typeof reports) =>
    mentionedPullRequests(threads, from, live).filter(({ thread }) =>
      connected.has(thread.environmentId),
    );
  const onScreen = [...openLinks, ...mentioned(reports)];
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks GitHub about each pull request the page starts to show, once per change
  useEffect(() => read(onScreen));
  const current = buildPile(threads, reports, live);
  const [lastSync, setLastSync] = useLocalStorage("t3code.custom.pileLastSync.v2", null, LastSync);
  const [progress, setProgress] = useState<Progress | null>(null);
  // The rows stay put during a sync, then move once.
  const [held, setHeld] = useState<Pile | null>(null);
  const pile = held ?? current;
  const [changes, setChanges] = useState<PileChanges | "first" | null>(null);
  const { tools: rowTools, dialog } = useRowTools({
    threads,
    reports,
    pullRequests: openLinks,
    live: pileLive,
  });
  const syncing = progress !== null;

  /** Threads first, because their reports name the pull requests to ask GitHub about. */
  const syncAll = async () => {
    setHeld(current);
    setProgress({ phase: "threads", done: 0, total: withReports.length });
    const newReports = await refresh(withReports, (done) =>
      setProgress({ phase: "threads", done, total: withReports.length }),
    );
    if (newReports === null) return;
    const pullRequests = [...openLinks, ...mentioned(newReports)];
    setProgress({ phase: "pull-requests", done: 0, total: pullRequests.length });
    const synced = await sync(pullRequests, (done) =>
      setProgress({ phase: "pull-requests", done, total: pullRequests.length }),
    );
    if (synced === null) return;
    setProgress(null);
    setHeld(null);
    const unreadThreads = withReports.filter(
      (thread) => newReports.get(pileThreadKey(thread))?.failed,
    ).length;
    // A mention can be an issue or a typo, so only linked pull requests count as missed.
    const missed = openLinks.filter(({ key }) => synced.failed.has(key)).length;
    const wanted = withReports.length + openLinks.length;
    // Nothing could be read, so nothing was synced.
    if (wanted > 0 && unreadThreads + missed === wanted) return;
    const updated = buildPile(threads, newReports, synced.live);
    const after = snapshotPile(updated);
    setChanges(
      lastSync === null ? "first" : pileChanges(lastSync, after, updated.finishedPullRequests),
    );
    setLastSync({ ...after, complete: unreadThreads + missed === 0 });
  };
  const reading = targets.filter((thread) => !reports.has(pileThreadKey(thread))).length;
  const unread = withReports.filter((thread) => reports.get(pileThreadKey(thread))?.failed).length;
  const connecting = environments.filter(
    ({ connection }) => connection.phase === "connecting" || connection.phase === "reconnecting",
  );
  const offline = environments.filter(
    (environment) => !connected.has(environment.environmentId) && !connecting.includes(environment),
  );
  const names = (list: typeof environments) => list.map(({ label }) => label).join(", ");
  const tools: PileTools = {
    ...rowTools,
    report: (thread) => reports.get(pileThreadKey(thread))?.report ?? null,
    lastIn: ({ key }) =>
      pile.goals.find(
        ({ openCount, mergedCount, pullRequests }) =>
          openCount === 1 && mergedCount > 0 && pullRequests[0]?.key === key,
      )?.name ?? null,
  };
  const failedCount = openLinks.filter(({ key }) => failed.has(key)).length;
  const loading = !bootstrapped && threads.length === 0;
  // Only a sync reads the threads past the first ones.
  const unseen = withReports.some((thread) => !reports.has(pileThreadKey(thread)));
  const checking = reading > 0 || (readingPullRequests.size > 0 && pile.unread.length > 0);
  const uncertain =
    checking ||
    unseen ||
    offline.length > 0 ||
    connecting.length > 0 ||
    unread > 0 ||
    failedCount > 0;
  const [query, setQuery] = useKept("pile:search", "");
  const label = (thread: PileThread) =>
    environments.find(({ environmentId }) => environmentId === thread.environmentId)?.label ?? "";
  const searching = query.trim() !== "";
  const shown = searching ? searchPile(pile, query, label) : pile;
  const yourCount = countIn(pile.yours);
  const agentCount = countIn(pile.agents);
  const searchable =
    searching || pile.openCount > SEARCH_FROM || pile.questions.length > SEARCH_FROM;
  const restSection = agentCount > 0 ? "agents" : pile.unread.length > 0 ? "unread" : "yours";
  const scrollRef = useRef<HTMLDivElement>(null);
  const jumpTo = (section: SectionId, row?: string) => {
    setQuery("");
    setKept(`pile:open:${section}`, true);
    if (row !== undefined) setKept(`pile:all:${section}`, true);
    // Once the section has finished opening, or the page is still too short to scroll there.
    setTimeout(() => {
      const target =
        row === undefined
          ? null
          : scrollRef.current?.querySelector(`#pile-${section} [${ROW}="${CSS.escape(row)}"]`);
      (target ?? scrollRef.current?.querySelector(`#pile-${section}`))?.scrollIntoView({
        block: "start",
      });
      target?.querySelector<HTMLElement>("[data-thread-link]")?.focus({ preventScroll: true });
    }, SECTION_OPENS_MS);
  };
  useReturn(scrollRef, !loading);
  const agentPullRequests = pile.agents.flatMap((row) => row.pullRequests);
  const workCount = (work: ReturnType<typeof agentWork>) =>
    agentPullRequests.filter((pullRequest) => agentWork(pullRequest) === work).length;
  const [fixes, reviews, inProgress] = [
    workCount("fix"),
    workCount("review"),
    workCount("progress"),
  ];
  const agentSummary = [
    fixes > 0
      ? gt`${plural({ count: fixes }, { one: part`1 needs a fix`, other: part`${{ count: fixes }} need fixes` })}`
      : null,
    reviews > 0
      ? gt`${plural({ count: reviews }, { one: part`1 needs reviews`, other: part`${{ count: reviews }} need reviews` })}`
      : null,
    inProgress > 0 ? gt`${{ count: inProgress }} in progress` : null,
  ]
    .filter((entry) => entry !== null)
    .join(" · ");

  return (
    <SidebarInset
      {...workspaceAreaProps("pile", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} className="border-b">
        <WorkspaceBreadcrumb ariaLabel={gt`Pile breadcrumb`} className="flex-1">
          <WorkspaceBreadcrumbItem current>
            <WorkspaceBreadcrumbText>
              <T>The pile</T>
            </WorkspaceBreadcrumbText>
          </WorkspaceBreadcrumbItem>
        </WorkspaceBreadcrumb>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="tabular-nums">
            {progress !== null ? (
              progress.phase === "threads" ? (
                gt`Threads ${{ done: progress.done }} of ${{ total: progress.total }}`
              ) : (
                gt`PRs ${{ done: progress.done }} of ${{ total: progress.total }}`
              )
            ) : lastSync === null ? (
              <T>Not synced yet</T>
            ) : (
              <>
                <span className="max-sm:sr-only">
                  {lastSync.complete ? <T>Synced</T> : <T>Partly synced</T>}{" "}
                </span>
                <RelativeTime timestamp={new Date(lastSync.at).toISOString()} />
              </>
            )}
          </span>
          <Button
            disabled={syncing || loading}
            onClick={() => void syncAll()}
            size="sm"
            variant="outline"
          >
            <RefreshIcon refreshing={syncing} />
            {syncing ? <T>Syncing…</T> : <T>Sync</T>}
          </Button>
        </div>
      </WorkspacePageHeader>
      <div
        ref={scrollRef}
        className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto"
        data-pile-scroll
      >
        <div className="@container mx-auto w-full max-w-3xl px-4 pt-5 pb-16">
          {loading ? (
            <p className="text-sm text-muted-foreground" role="status">
              <T>Loading your threads…</T>
            </p>
          ) : (
            <h1 className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              <Total count={yourCount} onClick={() => jumpTo("yours")} strong>
                {gt`${plural({ count: yourCount }, { one: part`${{ count: yourCount }} PR needs you`, other: part`${{ count: yourCount }} PRs need you` })}`}
              </Total>
              <Total count={pile.questionCount} onClick={() => jumpTo("questions")} strong>
                {gt`${plural({ count: pile.questionCount }, { one: part`${{ count: pile.questionCount }} question`, other: part`${{ count: pile.questionCount }} questions` })}`}
              </Total>
              <Total count={pile.openCount} onClick={() => jumpTo(restSection)}>
                {gt`${plural({ count: pile.openCount }, { one: part`${{ count: pile.openCount }} open PR`, other: part`${{ count: pile.openCount }} open PRs` })}`}
              </Total>
            </h1>
          )}
          {searchable && !loading ? (
            <InputGroup className="mt-3">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                aria-label={gt`Find a PR or thread`}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => (event.key === "Escape" ? setQuery("") : undefined)}
                placeholder={gt`Find a PR or thread`}
                type="search"
                value={query}
              />
            </InputGroup>
          ) : null}
          <div className="mt-2 space-y-1 text-sm text-muted-foreground" role="status">
            {offline.length > 0 ? (
              <p className="text-warning-foreground">
                {gt`Offline: ${{ names: names(offline) }}. Its items may be old or missing.`}
              </p>
            ) : null}
            {connecting.length > 0 ? (
              <p>{gt`Connecting to ${{ names: names(connecting) }}…`}</p>
            ) : null}
            {checking && !syncing ? (
              <p>
                <T>Checking what's new…</T>
              </p>
            ) : null}
            {failedCount > 0 ? (
              <p className="text-warning-foreground">
                {gt`${plural(
                  { count: failedCount },
                  {
                    one: part`${{ count: failedCount }} PR couldn't be checked. Its status may be old.`,
                    other: part`${{ count: failedCount }} PRs couldn't be checked. Their status may be old.`,
                  },
                )}`}
              </p>
            ) : null}
            {unread > 0 ? (
              <p className="text-warning-foreground">
                {gt`${plural(
                  { count: unread },
                  {
                    one: part`${{ count: unread }} thread couldn't be read. Its questions may be old.`,
                    other: part`${{ count: unread }} threads couldn't be read. Their questions may be old.`,
                  },
                )}`}
              </p>
            ) : null}
          </div>

          {changes === null || syncing ? null : <Changes changes={changes} />}

          {loading ? null : (
            <>
              {searching &&
              [
                shown.yours,
                shown.questions,
                shown.unread,
                shown.agents,
                shown.finishedQuestions,
              ].every((list) => list.length === 0) ? (
                <p className="mt-8 text-sm text-muted-foreground" role="status">
                  <T>No matches.</T>{" "}
                  <Button onClick={() => setQuery("")} size="sm" variant="outline">
                    <T>Clear search</T>
                  </Button>
                </p>
              ) : null}
              {!searching && yourCount === 0 && pile.questions.length === 0 ? (
                <p className="mt-8 text-sm text-muted-foreground">
                  {uncertain ? (
                    <T>Nothing found so far.</T>
                  ) : pile.openCount === 0 ? (
                    <T>You're all caught up.</T>
                  ) : (
                    <T>Nothing needs you right now.</T>
                  )}
                </p>
              ) : null}
              {!searching && pile.goals.length >= MIN_GOALS ? (
                <Section
                  id="goals"
                  title={gt`Goals`}
                  count={pile.goals.length}
                  open
                  searching={searching}
                >
                  <Preview id="goals" searching={searching}>
                    {pile.goals.map((goal) => (
                      <GoalRow
                        key={goal.id}
                        goal={goal}
                        onNext={() =>
                          goal.next === null
                            ? undefined
                            : goal.next.kind === "question"
                              ? jumpTo("questions", pileThreadKey(goal.next.thread))
                              : jumpTo("yours", goal.next.pullRequest.key)
                        }
                      />
                    ))}
                  </Preview>
                </Section>
              ) : null}
              {shown.yours.length > 0 ? (
                <Section
                  id="yours"
                  title={gt`Needs you`}
                  count={countIn(shown.yours)}
                  open
                  searching={searching}
                >
                  <Preview id="yours" searching={searching}>
                    {shown.yours.map((row) => (
                      <PullRequestRow key={row.key} row={row} tools={tools} primary />
                    ))}
                  </Preview>
                </Section>
              ) : null}
              {shown.questions.length > 0 ? (
                <Section
                  id="questions"
                  title={gt`Questions`}
                  count={shown.questionCount}
                  open
                  searching={searching}
                >
                  <Preview id="questions" searching={searching}>
                    {shown.questions.map((questions) => (
                      <QuestionRow
                        key={pileThreadKey(questions.thread)}
                        questions={questions}
                        tools={tools}
                      />
                    ))}
                  </Preview>
                </Section>
              ) : null}
              {shown.unread.length > 0 ? (
                <Section
                  id="unread"
                  title={gt`Not checked yet`}
                  count={countIn(shown.unread)}
                  open
                  searching={searching}
                >
                  <Preview id="unread" searching={searching}>
                    {shown.unread.map((row) => (
                      <PullRequestRow key={row.key} row={row} tools={tools} />
                    ))}
                  </Preview>
                </Section>
              ) : null}
              {shown.agents.length > 0 ? (
                <Section
                  id="agents"
                  title={gt`Waiting for agents`}
                  {...(searching ? {} : { detail: agentSummary })}
                  count={countIn(shown.agents)}
                  searching={searching}
                >
                  <Preview id="agents" searching={searching}>
                    {shown.agents.map((row) => (
                      <PullRequestRow key={row.key} row={row} tools={tools} />
                    ))}
                  </Preview>
                </Section>
              ) : null}
              {shown.finishedQuestions.length > 0 ? (
                <Section
                  id="hidden"
                  searching={searching}
                  title={gt`Hidden questions`}
                  detail={gt`Their PRs are merged or closed`}
                  count={shown.finishedQuestions.length}
                >
                  <FinishedQuestions questions={shown.finishedQuestions} />
                </Section>
              ) : null}
            </>
          )}
        </div>
      </div>
      {dialog}
    </SidebarInset>
  );
}

/** What the last sync found, in one line that opens. It stays until the page is left. */
function Changes({ changes }: { changes: PileChanges | "first" }) {
  const gt = useGT();
  if (changes === "first")
    return (
      <p className="mt-3 text-sm text-muted-foreground" role="status">
        <T>First sync done. The next one shows what changed.</T>
      </p>
    );
  const questionCount = changes.newQuestions.reduce((total, { count }) => total + count, 0);
  const lines = [
    { title: gt`Now need you`, names: changes.nowYours, count: changes.nowYours.length },
    {
      title: gt`New questions`,
      names: changes.newQuestions.map(({ title, count }) =>
        count > 1 ? `${title} (${count})` : title,
      ),
      count: questionCount,
    },
    { title: gt`Now need fixing`, names: changes.nowBroken, count: changes.nowBroken.length },
    { title: gt`New PRs`, names: changes.added, count: changes.added.length },
    { title: gt`Merged or closed`, names: changes.finished, count: changes.finished.length },
  ].filter(({ count }) => count > 0);
  if (lines.length === 0)
    return (
      <p className="mt-3 text-sm text-muted-foreground" role="status">
        <T>Nothing new since the last sync.</T>
      </p>
    );
  return (
    <Collapsible className="mt-3" role="status">
      <FoldTrigger size="line">
        <span className="min-w-0 flex-1">
          <span className="font-medium">
            <T>Since the last sync</T>
          </span>
          <span className="text-muted-foreground">
            {lines.map(({ title, count }) => ` · ${title}: ${count}`).join("")}
          </span>
        </span>
      </FoldTrigger>
      <CollapsiblePanel>
        <dl className="space-y-1 pt-1 pl-6 text-sm">
          {lines.map(({ title, names }) => (
            <div key={title} className="wrap-anywhere">
              <dt className="inline text-muted-foreground">{`${title}: `}</dt>
              <dd className="inline">{names.join(", ")}</dd>
            </div>
          ))}
        </dl>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function Total({
  count,
  strong = false,
  onClick,
  children,
}: {
  count: number;
  strong?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  if (count === 0) return <span className="text-muted-foreground">{children}</span>;
  return (
    <button
      className={`cursor-pointer rounded-sm underline decoration-border underline-offset-4 outline-hidden hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${strong ? "font-semibold text-foreground" : "text-muted-foreground"}`}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

/** Puts the person back on the row they left, or on the next one that is still there. */
function useReturn(scrollRef: { readonly current: HTMLDivElement | null }, ready: boolean) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scroll position and focus live in the DOM
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!ready || !scroller) return;
    const visit = takeReturn();
    if (!visit) return;
    scroller.scrollTop = visit.scrollTop;
    const rows = new Map(
      [...scroller.querySelectorAll(`[${ROW}]`)].map((row) => [row.getAttribute(ROW), row]),
    );
    const row = visit.rows.map((key) => rows.get(key)).find((found) => found !== undefined);
    row?.scrollIntoView({ block: "nearest" });
    // The app moves focus itself when the page changes, so this has to come after it.
    setTimeout(
      () => row?.querySelector<HTMLElement>("[data-thread-link]")?.focus({ preventScroll: true }),
      50,
    );
  }, [ready, scrollRef]);
}

function Section({
  id,
  searching,
  title,
  detail,
  count,
  open = false,
  children,
}: {
  id: SectionId;
  /** A search opens every section, and leaves alone what was open before it. */
  searching: boolean;
  title: string;
  detail?: string;
  count: number;
  open?: boolean;
  children: ReactNode;
}) {
  const [kept, setOpen] = useKept(`pile:open:${id}`, open);
  return (
    <Collapsible
      className="mt-4"
      id={`pile-${id}`}
      open={searching || kept}
      onOpenChange={(next) => (searching ? undefined : setOpen(next))}
      render={<section />}
    >
      <h2 className="text-sm">
        <FoldTrigger size="section">
          <span className="min-w-0 flex-1">
            <span className="font-semibold text-foreground">{title}</span>
            {detail ? <span className="text-muted-foreground">{` · ${detail}`}</span> : null}
          </span>
          <span className="text-muted-foreground tabular-nums">{count}</span>
        </FoldTrigger>
      </h2>
      <CollapsiblePanel>{children}</CollapsiblePanel>
    </Collapsible>
  );
}

/** A list that starts short, so one long section cannot push the next off the page. */
function Preview({
  id,
  searching,
  children,
}: {
  id: SectionId;
  searching: boolean;
  children: ReactNode;
}) {
  const gt = useGT();
  const [all, setAll] = useKept(`pile:all:${id}`, false);
  const rows = Children.toArray(children);
  const hidden = all || searching ? 0 : Math.max(0, rows.length - PREVIEW_ROWS);
  return (
    <>
      <ul>{hidden > 0 ? rows.slice(0, PREVIEW_ROWS) : rows}</ul>
      {hidden > 0 ? (
        <Button onClick={() => setAll(true)} size="sm" variant="ghost-muted">
          {gt`Show ${{ count: hidden }} more`}
        </Button>
      ) : null}
    </>
  );
}

function FinishedQuestions({ questions }: { questions: ReadonlyArray<FinishedQuestion> }) {
  return (
    <ul className="space-y-2 pb-3 pl-6 text-sm text-muted-foreground">
      {questions.map(({ text, thread }) => (
        <li key={`${pileThreadKey(thread)} ${text}`} className="wrap-anywhere">
          <p className="first-letter:uppercase">{text}</p>
          <p className="text-xs">{thread.title}</p>
        </li>
      ))}
    </ul>
  );
}

function PullRequestRow({
  row,
  tools,
  primary = false,
}: {
  row: PileRow;
  tools: PileTools;
  /** The person's turn, so the main button stands out. */
  primary?: boolean;
}) {
  const gt = useGT();
  const first = row.pullRequests[0]!;
  if (row.pullRequests.length === 1)
    return (
      <li className="border-b py-3 last:border-b-0" {...{ [ROW]: first.key }}>
        <PullRequestBody pullRequest={first} title={first.label} tools={tools} primary={primary} />
      </li>
    );
  return (
    <li className="border-b py-3 text-sm last:border-b-0">
      <p className="font-medium wrap-anywhere text-foreground first-letter:uppercase">
        {first.label}
      </p>
      <p className="text-xs text-muted-foreground">
        {gt`Same change in ${{ count: row.repositoryCount }} repos`}
      </p>
      <ul className="pl-3">
        {row.pullRequests.map((pullRequest) => (
          <li key={pullRequest.key} className="pt-3" {...{ [ROW]: pullRequest.key }}>
            <PullRequestBody
              pullRequest={pullRequest}
              title={null}
              tools={tools}
              primary={primary}
            />
          </li>
        ))}
      </ul>
    </li>
  );
}

function PullRequestBody({
  pullRequest,
  title,
  tools,
  primary,
}: {
  pullRequest: PilePullRequest;
  title: string | null;
  tools: PileTools;
  primary: boolean;
}) {
  const gt = useGT();
  const goal = tools.lastIn(pullRequest);
  return (
    <RowLayout
      action={<MainButton pullRequest={pullRequest} tools={tools} primary={primary} />}
      menu={<PullRequestMenu pullRequest={pullRequest} tools={tools} />}
    >
      <div>
        {title === null ? null : (
          <p className="line-clamp-2 font-medium wrap-anywhere text-foreground first-letter:uppercase">
            {title}
          </p>
        )}
        <Identity thread={pullRequest.thread} tools={tools}>
          <PullRequestLink pullRequest={pullRequest} />
          <span aria-hidden>·</span>
        </Identity>
      </div>
      {pullRequest.status === null ? null : <Steps steps={pullRequest.status.steps} />}
      {goal === null ? null : (
        <p className="text-xs text-muted-foreground">{gt`Last open PR in ${{ goal }}`}</p>
      )}
      <PullRequestEvidence pullRequest={pullRequest} />
      {pullRequest.risk === "high" ? (
        <p className="text-xs text-warning-foreground">
          <T>High risk</T>
        </p>
      ) : null}
      <Details pullRequest={pullRequest} report={tools.report(pullRequest.thread)} />
    </RowLayout>
  );
}

/** Where a row's work lives: its thread, its machine, and whether the thread is busy. */
function Identity({
  thread,
  tools,
  children,
}: {
  thread: PileThread;
  tools: PileTools;
  children?: ReactNode;
}) {
  return (
    <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
      <span className="flex max-w-full min-w-0 items-center gap-1.5">
        {children}
        <ThreadLink thread={thread} />
      </span>
      <MachineMark environmentId={thread.environmentId} />
      {!tools.online(thread) ? (
        <span className="text-warning-foreground">
          <T>Offline</T>
        </span>
      ) : isActive(resolveState(thread)) ? (
        <span className="flex items-center gap-1">
          <ClockIcon aria-hidden className="size-3.5 text-info-foreground" />
          <T context="thread state">Running</T>
        </span>
      ) : null}
    </div>
  );
}

/** Everything that helps a decision but isn't needed to scan the pile. */
function Details({
  pullRequest,
  report,
}: {
  pullRequest: PilePullRequest;
  report: ThreadReport | null;
}) {
  const gt = useGT();
  const { status, author, win, risk, change } = pullRequest;
  const more = Math.max(0, (status?.steps.length ?? 0) - VISIBLE_STEPS);
  const facts = [
    author === null
      ? gt`Author unknown, so all three models review it`
      : gt`Written by ${{ name: MODEL_NAMES[author] }}`,
    win === null
      ? null
      : { high: gt`High benefit`, medium: gt`Medium benefit`, low: gt`Low benefit` }[win],
    risk === null
      ? null
      : { high: gt`High risk`, medium: gt`Medium risk`, low: gt`Low risk` }[risk],
  ].filter((fact) => fact !== null);
  const summaries = (status?.reviews ?? []).filter(({ summary }) => summary !== null);
  return (
    <RowFold
      id={pullRequest.key}
      label={
        more > 0
          ? gt`${plural({ count: more }, { one: part`${{ count: more }} more step`, other: part`${{ count: more }} more steps` })}`
          : gt`Details`
      }
    >
      {status === null ? null : <Steps steps={status.steps} from={VISIBLE_STEPS} />}
      <ThreadSummary report={report} older={isActive(resolveState(pullRequest.thread))} />
      {pullRequest.label === pullRequest.title ? null : (
        <p className="wrap-anywhere text-foreground">{pullRequest.title}</p>
      )}
      <p>{facts.join(" · ")}</p>
      {change === null ? null : <p className="wrap-anywhere tabular-nums">{change}</p>}
      {summaries.map(({ name, summary }) => (
        <p key={name} className="wrap-anywhere">
          <span className="text-foreground">{`${MODEL_NAMES[name]}: `}</span>
          {summary}
        </p>
      ))}
      <TrialNote pullRequest={pullRequest} />
    </RowFold>
  );
}

/** The thread's own summary, in the words of the strip above it. */
function ThreadSummary({ report, older }: { report: ThreadReport | null; older: boolean }) {
  const caught = report?.catches.map(withoutCatchLabel).find(Boolean);
  if (!report?.result && !caught) return null;
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
      {report?.result ? (
        <>
          <dt>{older ? <T>Last result</T> : <T>Result</T>}</dt>
          <dd className="wrap-anywhere text-foreground first-letter:uppercase">{report.result}</dd>
        </>
      ) : null}
      {caught ? (
        <>
          <dt>
            <T context="a caveat about the result">Catch</T>
          </dt>
          <dd className="wrap-anywhere text-foreground first-letter:uppercase">{caught}</dd>
        </>
      ) : null}
    </dl>
  );
}

function RowFold({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  const [open, setOpen] = useKept(`pile:details:${id}`, false);
  return (
    <Collapsible open={open} onOpenChange={(next) => setOpen(next)}>
      <FoldTrigger size="row">{label}</FoldTrigger>
      <CollapsiblePanel>
        <div className="space-y-1.5 pt-1 pb-1 pl-4.5 text-xs text-muted-foreground">{children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function QuestionRow({ questions, tools }: { questions: PileQuestions; tools: PileTools }) {
  const gt = useGT();
  const { thread, pending, items } = questions;
  // A newer report may ask again, so each report can be asked about once.
  const id = `${pileThreadKey(thread)}:${thread.updatedAt}`;
  const sent = tools.asked.has(id);
  // A live request leads, and the report's questions fold under it.
  const lead = pending === null ? items[0]! : null;
  const [open, setOpen] = useKept(`pile:questions:${pileThreadKey(thread)}`, false);
  const rest = lead === null ? items : items.slice(1);
  const finishedNames = lead?.finished.length ?? 0;
  // Two lines hold about this much in a narrow pane, and twice that in a wide one.
  const clipped = (lead?.text.length ?? 0) > 85;
  const onlyNarrow = rest.length === 0 && finishedNames === 0 && (lead?.text.length ?? 0) <= 170;
  return (
    <li className="border-b py-3 last:border-b-0" {...{ [ROW]: pileThreadKey(thread) }}>
      <RowLayout
        action={
          <>
            {sent ? <RequestSent /> : null}
            <OpenThread thread={thread} />
          </>
        }
        menu={
          pending === null ? (
            <RowMenu label={gt`More for ${{ title: thread.title }}`}>
              <MenuItem
                disabled={sent || !tools.online(thread)}
                onClick={() => tools.ask(thread, UPDATE_REQUEST, id)}
              >
                <T>Ask what's still open</T>
              </MenuItem>
            </RowMenu>
          ) : null
        }
      >
        <div>
          {lead === null ? (
            <p className="font-medium text-foreground">
              {pending === "approval" ? <T>Needs your approval</T> : <T>Needs your answer</T>}
            </p>
          ) : (
            <p
              className={`wrap-anywhere text-foreground first-letter:uppercase ${open ? "" : "line-clamp-2"}`}
            >
              {lead.text}
            </p>
          )}
          <Identity thread={thread} tools={tools} />
        </div>
        {rest.length > 0 || finishedNames > 0 || clipped ? (
          <Collapsible
            className={onlyNarrow ? "@lg:hidden" : undefined}
            open={open}
            onOpenChange={(next) => setOpen(next)}
          >
            <FoldTrigger size="row">
              {rest.length === 0
                ? open
                  ? gt`Show less`
                  : gt`Show more`
                : lead === null
                  ? gt`${plural({ count: rest.length }, { one: part`${{ count: rest.length }} question`, other: part`${{ count: rest.length }} questions` })}`
                  : gt`${plural({ count: rest.length }, { one: part`${{ count: rest.length }} more question`, other: part`${{ count: rest.length }} more questions` })}`}
            </FoldTrigger>
            <CollapsiblePanel>
              <div className="space-y-2 pt-1 pl-4.5 text-sm">
                {lead === null ? null : <Finished names={lead.finished} />}
                {rest.map(({ text, finished }) => (
                  <div key={text}>
                    <p className="wrap-anywhere text-foreground first-letter:uppercase">{text}</p>
                    <Finished names={finished} />
                  </div>
                ))}
              </div>
            </CollapsiblePanel>
          </Collapsible>
        ) : null}
      </RowLayout>
    </li>
  );
}

function Finished({ names }: { names: ReadonlyArray<string> }) {
  const gt = useGT();
  return names.length === 0 ? null : (
    <p className="text-xs wrap-anywhere text-muted-foreground">
      {gt`Already merged or closed: ${{ names: names.join(", ") }}`}
    </p>
  );
}
