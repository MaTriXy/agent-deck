import type { EnvironmentThreadShell, ThreadStructure } from "@t3tools/client-runtime/state/models";
import {
  resolveThreadListStatus,
  resolveThreadRequest,
} from "@t3tools/client-runtime/state/thread-status";

import { parseThreadReport, type ThreadReport } from "./threadReport";

/** A report shorter than this is already as quick to read as the strip would be. */
const SHORT_REPORT_LENGTH = 200;

export type TldrRequest = "approval" | "input" | "action" | "request";
export type TldrState = "running" | "waiting" | "offline" | "failed" | "stopped" | "done";

export interface Tldr {
  readonly state: TldrState;
  /** Something the thread cannot continue without. */
  readonly request: TldrRequest | null;
  readonly error: string | null;
  readonly agents: number;
  readonly otherTasks: number;
  readonly startedAt: string | null;
  readonly result: string | null;
  /** The result comes from an earlier run, not from what the thread is doing now. */
  readonly resultIsOlder: boolean;
  readonly catches: ReadonlyArray<string>;
  /** The parsed report, once it is long enough and no newer run is under way. */
  readonly report: ThreadReport | null;
}

/**
 * The item id of the final message of the latest completed run. A string, so the strip renders
 * again only when there is a new report.
 */
export function selectReportItemId(thread: ThreadStructure | null): string | null {
  if (thread === null) return null;
  const { runs, visibleTurnItems } = thread;
  const completed = new Set(runs.filter((run) => run.status === "completed").map((run) => run.id));
  const row = visibleTurnItems.findLast(
    ({ item, visibility }) =>
      visibility !== "inherited" &&
      item.type === "assistant_message" &&
      !item.streaming &&
      item.delivery !== "async" &&
      item.phase !== "commentary" &&
      item.runId !== null &&
      completed.has(item.runId),
  );
  return row?.item.id ?? null;
}

export const isActive = (state: TldrState) =>
  state === "running" || state === "waiting" || state === "offline";

export function resolveState(shell: EnvironmentThreadShell): TldrState {
  // A request hides what the thread is doing, and the strip shows both.
  const status = resolveThreadListStatus({
    ...shell,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    pendingGuestMessageCount: 0,
  });
  switch (status) {
    case "preparing":
    case "working":
      return shell.runtime?.status === "waiting" ? "waiting" : "running";
    case "waiting":
      return "waiting";
    case "connecting":
    case "reconnecting":
    case "offline":
      return "offline";
    case "failed":
    case "limited":
      return "failed";
    default:
      return shell.latestRun?.status === "interrupted" || shell.latestRun?.status === "cancelled"
        ? "stopped"
        : "done";
  }
}

export const withoutCatchLabel = (text: string) =>
  text.replace(/^(?:downside|catch|caveat|warning|biggest problem|risk)s?\s*[:–—]\s*/iu, "");

export function buildTldr(shell: EnvironmentThreadShell, reportText: string | null): Tldr {
  const state = resolveState(shell);
  const request = resolveThreadRequest(shell);
  const active = isActive(state);
  const agents = active ? (shell.runningSubagentCount ?? 0) : 0;
  const otherTasks = active
    ? shell.pendingBackgroundTasks.filter((task) => task.kind !== "subagent").length
    : 0;

  const text = reportText?.trim() ?? "";
  const report = text.length < SHORT_REPORT_LENGTH ? null : parseThreadReport(text);
  // An older report's open questions may be answered already, so only a finished thread lists them.
  const current = state === "done" ? report : null;

  return {
    state,
    request,
    error:
      state === "failed" || state === "stopped" ? shell.source.lastError?.trim() || null : null,
    agents,
    otherTasks,
    startedAt: active ? (shell.runtime?.activityStartedAt ?? null) : null,
    result: report?.result ?? null,
    resultIsOlder: state !== "done",
    catches: (current?.catches ?? []).map(withoutCatchLabel).filter(Boolean),
    report: current,
  };
}
