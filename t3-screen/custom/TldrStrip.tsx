import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { part, plural, T, useGT } from "gt-react";
import { memo, type ReactNode, useEffect } from "react";

import { AgentElapsed } from "../components/chat/AgentElapsed";
import { Collapsible, CollapsiblePanel } from "../components/ui/collapsible";
import { cn } from "../lib/utils";
import {
  useAssistantMessageText,
  useQuietThreadShell,
  useQuietThreadShells,
  useThreadStructureValue,
} from "../state/entities";
import { useKept } from "./keptState";
import {
  buildPile,
  knownPullRequests,
  mentionedPullRequests,
  personAction,
  pileThreadKey,
  pullRequestKey,
  type PilePullRequest,
  type PileReport,
} from "./pile.logic";
import { usePileLive } from "./pileLive";
import { Steps } from "./PileStatus";
import {
  FoldTrigger,
  LINK,
  MainButton,
  PullRequestLink,
  PullRequestMenu,
  RowLayout,
  PullRequestEvidence,
  useRowTools,
  type RowTools,
} from "./PullRequestParts";
import type { ThreadReport } from "./threadReport";
import { buildTldr, isActive, selectReportItemId, type Tldr } from "./tldr.logic";

/** What the open thread came to and what it waits for, with the pile's own pull request rows. */
export const TldrStrip = memo(function TldrStrip({ threadRef }: { threadRef: ScopedThreadRef }) {
  const shell = useQuietThreadShell(threadRef);
  const reportItemId = useThreadStructureValue(threadRef, selectReportItemId);
  const reportText = useAssistantMessageText(threadRef, reportItemId ?? undefined);
  if (shell === null) return null;
  return <Strip key={pileThreadKey(shell)} shell={shell} tldr={buildTldr(shell, reportText)} />;
});

const NO_REPORTS: ReadonlyMap<string, PileReport> = new Map();

/** This thread's part of the pile, worked out by the pile's rules so the two never disagree. */
function useThreadPile(shell: EnvironmentThreadShell, report: ThreadReport | null) {
  const threads = useQuietThreadShells();
  const threadKey = pileThreadKey(shell);
  const reports =
    report === null
      ? NO_REPORTS
      : new Map([
          [
            threadKey,
            // The report belongs to the newest finished run, so nothing has answered it yet.
            { updatedAt: "", writtenAt: Number.MAX_SAFE_INTEGER, report, failed: false },
          ],
        ]);
  const live = usePileLive();
  const own = new Set(
    shell.pullRequests
      .filter(({ source }) => source !== "stack-dismissed")
      .map((link) => pullRequestKey(link)),
  );
  const pullRequests = knownPullRequests(threads).filter(
    ({ key, link }) => own.has(key) && link.snapshot?.state === "open",
  );
  const targets = [...pullRequests, ...mentionedPullRequests(threads, reports, live.live)];
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks GitHub about this thread's open pull requests, once per change
  useEffect(() => live.read(targets));
  const pile = buildPile(threads, reports, live.live);
  const { tools, dialog } = useRowTools({ threads, reports, pullRequests, live, inThread: true });
  return {
    tools,
    dialog,
    pullRequests: [...pile.yours, ...pile.agents, ...pile.unread]
      .flatMap((row) => row.pullRequests)
      .filter(({ key }) => own.has(key)),
    questions:
      pile.questions.find(({ thread }) => pileThreadKey(thread) === threadKey)?.items ?? [],
  };
}

function Strip({ shell, tldr }: { shell: EnvironmentThreadShell; tldr: Tldr }) {
  const gt = useGT();
  const threadKey = pileThreadKey(shell);
  const { tools, dialog, pullRequests, questions } = useThreadPile(shell, tldr.report);
  const [reportOpen, setReportOpen] = useKept(`strip:report:${threadKey}`, false);
  const [allOpen, setAllOpen] = useKept(`strip:prs:${threadKey}`, false);

  const states: Record<Tldr["state"], string> = {
    running: gt({ context: "thread state" })`Running`,
    waiting: gt({ context: "thread state" })`Waiting`,
    offline: gt({ context: "thread state" })`Connection lost`,
    failed: gt({ context: "thread state" })`Failed`,
    stopped: gt({ context: "thread state" })`Stopped`,
    done: gt({ context: "thread state" })`Done`,
  };
  const requests: Record<NonNullable<Tldr["request"]>, string> = {
    approval: gt`Needs your approval`,
    input: gt`Needs your answer`,
    action: gt`Waiting for you to finish something`,
    request: gt`A guest message is waiting for you`,
  };
  const { state, agents, otherTasks, catches } = tldr;
  const [question, ...moreQuestions] = questions;
  const [lead, ...others] = pullRequests;
  const work = [
    agents > 0
      ? gt`${plural({ agents }, { one: part`${{ agents }} agent`, other: part`${{ agents }} agents` })}`
      : null,
    otherTasks > 0
      ? gt`${plural({ otherTasks }, { one: part`${{ otherTasks }} background task`, other: part`${{ otherTasks }} background tasks` })}`
      : null,
  ].filter((entry) => entry !== null);
  const hasReport = tldr.result !== null || catches.length > 0 || moreQuestions.length > 0;
  const addsSomething =
    hasReport ||
    tldr.request !== null ||
    tldr.error !== null ||
    question !== undefined ||
    lead !== undefined ||
    work.length > 0 ||
    state === "failed" ||
    state === "stopped" ||
    state === "offline";
  if (!addsSomething) return null;

  const reportLabel = [
    tldr.result === null ? null : tldr.resultIsOlder ? gt`Last result` : gt`Result`,
    catches.length > 0
      ? gt`${plural({ count: catches.length }, { one: part`${{ count: catches.length }} catch`, other: part`${{ count: catches.length }} catches` })}`
      : null,
    moreQuestions.length > 0
      ? gt`${plural({ count: moreQuestions.length }, { one: part`${{ count: moreQuestions.length }} more question`, other: part`${{ count: moreQuestions.length }} more questions` })}`
      : null,
  ]
    .filter((entry) => entry !== null)
    .join(" · ");
  const openCount = gt`${plural({ count: pullRequests.length }, { one: part`${{ count: pullRequests.length }} open PR`, other: part`${{ count: pullRequests.length }} open PRs` })}`;

  return (
    <section
      aria-label={gt`Thread summary`}
      className="@container max-h-[45%] shrink-0 overflow-y-auto overscroll-contain border-b border-border bg-background px-3 py-2 text-sm sm:px-5"
      data-tldr-strip
    >
      <Collapsible open={reportOpen} onOpenChange={(open) => setReportOpen(open)}>
        <div className="flex min-h-7 flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
          <span
            className={cn(
              "text-sm font-medium",
              state === "failed" ? "text-destructive-foreground" : "text-foreground",
            )}
          >
            {states[state]}
          </span>
          {isActive(state) && state !== "offline" && tldr.startedAt !== null ? (
            <AgentElapsed
              compact
              agent={{ status: "running", startedAt: tldr.startedAt, completedAt: null }}
            />
          ) : null}
          {work.map((entry) => (
            <span key={entry}>{entry}</span>
          ))}
          {others.length > 0 ? (
            <button
              aria-expanded={allOpen}
              className={LINK}
              onClick={() => setAllOpen(!allOpen)}
              type="button"
            >
              {openCount}
            </button>
          ) : lead === undefined ? null : (
            <span>{openCount}</span>
          )}
          {hasReport ? (
            <span className="ms-auto">
              <FoldTrigger size="row">{reportLabel}</FoldTrigger>
            </span>
          ) : null}
        </div>
        <CollapsiblePanel>
          <dl className="grid gap-y-2 pt-1 pb-2">
            {tldr.result === null ? null : (
              <Fact label={tldr.resultIsOlder ? <T>Last result</T> : <T>Result</T>}>
                <Text>{tldr.result}</Text>
              </Fact>
            )}
            {catches.length === 0 ? null : (
              <Fact label={<T context="a caveat about the result">Catch</T>}>
                {catches.map((text) => (
                  <Text key={text}>{text}</Text>
                ))}
              </Fact>
            )}
            {moreQuestions.length === 0 ? null : (
              <Fact label={<T>Also asks</T>}>
                {moreQuestions.map(({ text }) => (
                  <Text key={text}>{text}</Text>
                ))}
              </Fact>
            )}
          </dl>
        </CollapsiblePanel>
      </Collapsible>
      <div className="space-y-1.5">
        {tldr.request === null ? null : (
          <p className="font-medium text-warning-foreground">{requests[tldr.request]}</p>
        )}
        {tldr.error === null ? null : <Text>{tldr.error}</Text>}
        {question === undefined ? null : (
          <p className="line-clamp-2 wrap-anywhere" dir="auto">
            <span className="font-medium text-warning-foreground">
              <T>Needs you</T>
              {": "}
            </span>
            {question.text}
          </p>
        )}
        {lead === undefined ? null : <PullRequestLine pullRequest={lead} tools={tools} />}
        {allOpen
          ? others.map((pullRequest) => (
              <PullRequestLine key={pullRequest.key} pullRequest={pullRequest} tools={tools} />
            ))
          : null}
      </div>
      {dialog}
    </section>
  );
}

function PullRequestLine({
  pullRequest,
  tools,
}: {
  pullRequest: PilePullRequest;
  tools: RowTools;
}) {
  return (
    <RowLayout
      action={
        <MainButton
          pullRequest={pullRequest}
          primary={personAction(pullRequest) !== null}
          tools={tools}
        />
      }
      menu={<PullRequestMenu pullRequest={pullRequest} tools={tools} />}
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <PullRequestLink pullRequest={pullRequest} />
        {pullRequest.status === null ? (
          <span className="min-w-0 truncate text-muted-foreground">{pullRequest.title}</span>
        ) : (
          <Steps steps={pullRequest.status.steps} />
        )}
      </div>
      <PullRequestEvidence pullRequest={pullRequest} />
    </RowLayout>
  );
}

function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-x-3 gap-y-0.5 @md:grid-cols-[5.5rem_minmax(0,1fr)]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="m-0 grid min-w-0 gap-1">{children}</dd>
    </div>
  );
}

function Text({ children }: { children: string }) {
  return (
    <p className="line-clamp-3 wrap-anywhere first-letter:uppercase" dir="auto">
      {children}
    </p>
  );
}
