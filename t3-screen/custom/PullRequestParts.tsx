import { useNavigate } from "@tanstack/react-router";
import { ChevronRightIcon, EllipsisIcon } from "lucide-react";
import { T, useGT } from "gt-react";
import { useState, type ReactNode } from "react";

import { useOpenInSystemBrowser } from "../browser/useOpenInSystemBrowser";
import { Button } from "../components/ui/button";
import { CollapsibleTrigger } from "../components/ui/collapsible";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../components/ui/menu";
import { useOpenPrLink } from "../lib/openPullRequestLink";
import { cn } from "../lib/utils";
import { useEnvironments } from "../state/environments";
import { buildThreadRouteParams } from "../threadRoutes";
import { DecideDialog, type Answer, type DecideResult } from "./DecideDialog";
import type { HumanChoice } from "./gate.logic";
import { rememberVisit } from "./keptState";
import {
  buildPile,
  isIncomplete,
  personAction,
  pileThreadKey,
  type KnownPullRequest,
  type PilePullRequest,
  type PileReport,
  type PileThread,
} from "./pile.logic";
import { agentRequest, usePileActions } from "./pileActions";
import type { PileLive } from "./pileLive";
import { IncompleteNote, StatusLights } from "./PileStatus";

/** What a row can do. The pile and the strip above a thread share it, so they always agree. */
export interface RowTools {
  /** The row sits in the thread itself, so it does not offer to open it. */
  readonly inThread: boolean;
  readonly online: (thread: PileThread) => boolean;
  readonly reading: ReadonlySet<string>;
  readonly failed: ReadonlySet<string>;
  readonly asked: ReadonlySet<string>;
  readonly sync: (key: string) => void;
  readonly ask: (thread: PileThread, text: string, id: string) => void;
  readonly decide: (pullRequest: PilePullRequest, answer: Answer) => void;
}

/** The row actions, and the dialog they open. */
export function useRowTools({
  threads,
  reports,
  pullRequests,
  live: { live, reading, failed, sync },
  inThread = false,
}: {
  threads: ReadonlyArray<PileThread>;
  reports: ReadonlyMap<string, PileReport>;
  /** The ones a row can sync. */
  pullRequests: ReadonlyArray<KnownPullRequest>;
  live: PileLive;
  inThread?: boolean;
}): { readonly tools: RowTools; readonly dialog: ReactNode } {
  const { environments } = useEnvironments();
  const connected = new Set(
    environments
      .filter(({ connection }) => connection.phase === "connected")
      .map(({ environmentId }) => environmentId),
  );
  const [deciding, setDeciding] = useState<{
    readonly pullRequest: PilePullRequest;
    readonly answer: Answer;
  } | null>(null);
  const { asked, ask, decide } = usePileActions();
  const find = (from: typeof live, key: string) => {
    const { yours, agents, unread } = buildPile(threads, reports, from);
    return [...yours, ...agents, ...unread]
      .flatMap((row) => row.pullRequests)
      .find((entry) => entry.key === key);
  };
  const syncOne = async (key: string) => {
    const found = pullRequests.find((entry) => entry.key === key);
    return found ? sync([found]) : null;
  };
  /** Looks again right before posting, so a decision never lands on something unseen. */
  const postDecision = async (
    shown: PilePullRequest,
    choice: HumanChoice,
    note: string,
  ): Promise<DecideResult> => {
    const synced = await syncOne(shown.key);
    if (synced === null || synced.failed.has(shown.key)) return "unchecked";
    const fresh = find(synced.live, shown.key);
    if (!fresh) return "gone";
    if (isIncomplete(fresh)) return "incomplete";
    if (
      fresh.headSha !== shown.headSha ||
      JSON.stringify(fresh.status) !== JSON.stringify(shown.status)
    ) {
      setDeciding((open) => open && { ...open, pullRequest: fresh });
      return "changed";
    }
    if (!(await decide(shown, choice, note))) return "failed";
    void syncOne(shown.key);
    return "saved";
  };

  return {
    tools: {
      inThread,
      online: ({ environmentId }) => connected.has(environmentId),
      reading,
      failed,
      asked,
      sync: (key) => void syncOne(key),
      ask: (thread, text, id) => void ask(thread, text, id),
      decide: (pullRequest, answer) => setDeciding({ pullRequest, answer }),
    },
    dialog: deciding ? (
      <DecideDialog
        pullRequest={deciding.pullRequest}
        answer={deciding.answer}
        onClose={() => setDeciding(null)}
        onDecide={(choice, note) => postDecision(deciding.pullRequest, choice, note)}
      />
    ) : null,
  };
}

/** `owner/ios` and 5 as "ios #5". */
export const nameOf = ({ repository, number }: Pick<PilePullRequest, "repository" | "number">) =>
  `${repository.split("/").at(-1) ?? repository} #${number}`;

export const ROW = "data-pile-row";

/** Opens a thread, and remembers the row it was opened from so the way back leads there. */
export function useOpenThread() {
  const navigate = useNavigate();
  return (thread: PileThread, from?: Element | null) => {
    const row = from?.closest(`[${ROW}]`);
    const scroller = row?.closest("[data-pile-scroll]");
    if (row && scroller) {
      const rows = [...scroller.querySelectorAll(`[${ROW}]`)];
      rememberVisit({
        threadKey: pileThreadKey(thread),
        scrollTop: scroller.scrollTop,
        rows: rows.slice(rows.indexOf(row)).map((entry) => entry.getAttribute(ROW)!),
      });
    }
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams({ environmentId: thread.environmentId, threadId: thread.id }),
    });
  };
}

export function OpenThread({ thread }: { thread: PileThread }) {
  const gt = useGT();
  const openThread = useOpenThread();
  return (
    <Button
      aria-label={gt`Open thread ${{ title: thread.title }}`}
      onClick={(event) => openThread(thread, event.currentTarget)}
      variant="outline"
    >
      <T>Open thread</T>
    </Button>
  );
}

/** Opens and closes the panel it sits above, with an arrow that shows which it is. */
export function FoldTrigger({
  size,
  children,
}: {
  size: "section" | "line" | "row";
  children: ReactNode;
}) {
  const arrow = (
    <ChevronRightIcon
      aria-hidden
      className={cn(
        "shrink-0 text-muted-foreground transition-transform group-data-panel-open:rotate-90 motion-reduce:transition-none",
        size === "row" ? "size-3.5" : "size-4",
      )}
    />
  );
  if (size === "row")
    return (
      <CollapsibleTrigger className="group -ml-0.5 flex min-h-7 items-center gap-1 rounded-md pr-2 text-left text-xs text-muted-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
        {arrow}
        {children}
      </CollapsibleTrigger>
    );
  return (
    <CollapsibleTrigger
      className={cn(
        "group flex w-full items-center gap-2 rounded-md text-left text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        size === "section" ? "min-h-11" : "min-h-9",
      )}
    >
      {arrow}
      {children}
    </CollapsibleTrigger>
  );
}

/**
 * Text beside its main button and menu. In a narrow pane the button moves below the text, so
 * the text keeps its width.
 */
export function RowLayout({
  children,
  action,
  menu,
}: {
  children: ReactNode;
  action: ReactNode;
  menu: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 text-sm @lg:grid-cols-[minmax(0,1fr)_auto_auto]">
      <div className="min-w-0 space-y-1.5">{children}</div>
      <div className="col-start-1 row-start-2 mt-2 flex items-center gap-2 @lg:col-start-2 @lg:row-start-1 @lg:mt-0 @lg:self-start">
        {action}
      </div>
      <div className="col-start-2 row-start-1 self-start @lg:col-start-3">{menu}</div>
    </div>
  );
}

type MainAction = "decide" | "ask" | "view" | "github" | "thread" | "sync";

/** The one button that moves this pull request forward. */
function mainAction(pullRequest: PilePullRequest): MainAction {
  const first = pullRequest.status?.steps[0]?.kind;
  if (first === undefined) return "sync";
  const person = personAction(pullRequest);
  if (person !== null)
    return { decide: "decide", read: "github", merge: "view" }[person] as MainAction;
  if (agentRequest(pullRequest) !== null) return "ask";
  return first === "draft" ? "thread" : "view";
}

export function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Menu>
      <MenuTrigger aria-label={label} render={<Button size="icon" variant="ghost-muted" />}>
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup align="end">{children}</MenuPopup>
    </Menu>
  );
}

/** The main button, or the two answers when a person has to approve. */
export function MainButton({
  pullRequest,
  tools,
  primary,
}: {
  pullRequest: PilePullRequest;
  tools: RowTools;
  /** The person's turn, so the button stands out. */
  primary: boolean;
}) {
  const gt = useGT();
  // No thread here: the link opens on the pull requests page, not in a hidden thread panel.
  const openPrLink = useOpenPrLink();
  const openInBrowser = useOpenInSystemBrowser(null);
  const { status, thread } = pullRequest;
  const name = nameOf(pullRequest);
  const main = mainAction(pullRequest);
  const request = agentRequest(pullRequest);
  // A new version is a new request.
  const id = `${pullRequest.key}@${pullRequest.headSha}:${request?.kind}`;
  const offline = !tools.online(thread);
  const variant = primary ? "default" : "outline";
  const view = (
    <Button
      aria-label={gt`View ${{ name }}`}
      onClick={(event) => openPrLink(event, pullRequest.url)}
      variant={variant}
    >
      <T>View PR</T>
    </Button>
  );
  if (main === "ask" && tools.asked.has(id))
    return (
      <>
        <RequestSent />
        {tools.inThread ? null : <OpenThread thread={thread} />}
      </>
    );
  switch (main) {
    case "decide":
      return (
        <>
          <Button
            aria-label={gt`Approve ${{ name }}`}
            disabled={offline}
            onClick={() => tools.decide(pullRequest, "approve")}
            variant={variant}
          >
            <T>Approve</T>
          </Button>
          {status?.human?.decision === "hold" ? null : (
            <Button
              aria-label={gt`Hold ${{ name }}`}
              disabled={offline}
              onClick={() => tools.decide(pullRequest, "hold")}
              variant="outline"
            >
              <T context="stop a pull request from merging">Hold</T>
            </Button>
          )}
        </>
      );
    case "ask":
      return (
        <Button
          aria-label={
            request?.kind === "fix"
              ? gt`Ask an agent to fix ${{ name }}`
              : gt`Get reviews of ${{ name }}`
          }
          disabled={offline}
          onClick={() => (request ? tools.ask(thread, request.text, id) : undefined)}
          variant={variant}
        >
          {request?.kind === "fix" ? <T>Ask to fix</T> : <T>Get reviews</T>}
        </Button>
      );
    case "github":
      return (
        <Button onClick={() => void openInBrowser(pullRequest.url)} variant={variant}>
          <T>View on GitHub</T>
        </Button>
      );
    case "sync":
      return (
        <Button
          aria-label={gt`Check ${{ name }}`}
          disabled={offline || tools.reading.has(pullRequest.key)}
          onClick={() => tools.sync(pullRequest.key)}
          variant="outline"
        >
          {tools.reading.has(pullRequest.key) ? (
            <T>Checking…</T>
          ) : tools.failed.has(pullRequest.key) ? (
            <T>Retry</T>
          ) : (
            <T>Check</T>
          )}
        </Button>
      );
    case "thread":
      return tools.inThread ? view : <OpenThread thread={thread} />;
    default:
      return view;
  }
}

export function RequestSent() {
  return (
    <span className="text-xs text-muted-foreground">
      <T>Request sent</T>
    </span>
  );
}

export function PullRequestMenu({
  pullRequest,
  tools,
}: {
  pullRequest: PilePullRequest;
  tools: RowTools;
}) {
  const gt = useGT();
  const openPrLink = useOpenPrLink();
  const offline = !tools.online(pullRequest.thread);
  return (
    <RowMenu label={gt`More for ${{ name: nameOf(pullRequest) }}`}>
      <MenuItem onClick={(event) => openPrLink(event, pullRequest.url)}>
        <T>View PR</T>
      </MenuItem>
      {pullRequest.status?.human?.decision === "approve" && !isIncomplete(pullRequest) ? (
        <MenuItem disabled={offline} onClick={() => tools.decide(pullRequest, "hold")}>
          <T>Put on hold</T>
        </MenuItem>
      ) : null}
      <MenuItem
        disabled={offline || tools.reading.has(pullRequest.key)}
        onClick={() => tools.sync(pullRequest.key)}
      >
        <T>Sync this PR</T>
      </MenuItem>
    </RowMenu>
  );
}

export const LINK =
  "cursor-pointer rounded-sm underline decoration-border underline-offset-3 outline-hidden hover:text-foreground hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

export function PullRequestLink({ pullRequest }: { pullRequest: PilePullRequest }) {
  const openPrLink = useOpenPrLink();
  return (
    <a
      className={`${LINK} shrink-0`}
      href={pullRequest.url}
      onClick={(event) => openPrLink(event, pullRequest.url)}
    >
      {nameOf(pullRequest)}
    </a>
  );
}

export function ThreadLink({ thread }: { thread: PileThread }) {
  const openThread = useOpenThread();
  return (
    <button
      className={`${LINK} min-w-0 truncate`}
      data-thread-link
      onClick={(event) => openThread(thread, event.currentTarget)}
      type="button"
    >
      {thread.title}
    </button>
  );
}

/** What has been checked, the same wherever a pull request appears. */
export function PullRequestEvidence({ pullRequest }: { pullRequest: PilePullRequest }) {
  const { status } = pullRequest;
  if (status === null) return null;
  return (
    <>
      <StatusLights status={status} />
      {isIncomplete(pullRequest) ? <IncompleteNote /> : null}
    </>
  );
}
