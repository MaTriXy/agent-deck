import { createEnvironmentRpcCommand, runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import { useEffect, useRef, useState } from "react";

import { pullRequestChecksState } from "../components/pullRequest/pullRequestPresentation";
import { connectionAtomRuntime } from "../connection/runtime";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readGate, type LivePullRequest } from "./gate.logic";
import type { KnownPullRequest } from "./pile.logic";

const CONCURRENCY = 4;

const detailRead = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:pull-requests:pile-detail",
  tag: WS_METHODS.pullRequestsDetail,
});
const activityRead = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:pull-requests:pile-activity",
  tag: WS_METHODS.pullRequestsActivity,
});
const cacheClear = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:pull-requests:pile-invalidate",
  tag: WS_METHODS.pullRequestsInvalidate,
});

// Outlives the page, so coming back does not ask GitHub again for what has not changed.
const reads = new Map<string, LivePullRequest>();

async function readPullRequest(
  { link, thread }: KnownPullRequest,
  fresh: boolean,
  signal: AbortSignal,
): Promise<LivePullRequest> {
  const reference = {
    projectId: thread.projectId,
    host: link.host,
    repository: link.repository,
    number: link.number,
  };
  const { environmentId } = thread;
  const options = { signal, reportFailure: false };
  if (fresh)
    await runAtomCommand(
      appAtomRegistry,
      cacheClear,
      { environmentId, input: { reference } },
      options,
    );
  const target = { environmentId, input: reference };
  const [detail, activity] = await Promise.all([
    runAtomCommand(appAtomRegistry, detailRead, target, options),
    runAtomCommand(appAtomRegistry, activityRead, target, options),
  ]);
  if (detail._tag !== "Success" || activity._tag !== "Success")
    throw new Error("The pull request could not be read.");
  const headSha = detail.value.headSha ?? null;
  return {
    readAt: Date.now(),
    state: detail.value.state,
    isDraft: detail.value.isDraft,
    headSha,
    checks: pullRequestChecksState(detail.value.checks),
    mergeability: detail.value.mergeability,
    openComments: activity.value.reviewThreads.filter(({ isResolved }) => !isResolved).length,
    incomplete: activity.value.commentsTruncated || activity.value.reviewThreadsTruncated === true,
    gate: readGate(activity.value.comments, headSha),
  };
}

export interface PileLive {
  readonly live: ReadonlyMap<string, LivePullRequest>;
  readonly reading: ReadonlySet<string>;
  readonly failed: ReadonlySet<string>;
  /** Reads what is new or has changed. Safe to call on every render. */
  readonly read: (targets: ReadonlyArray<KnownPullRequest>) => void;
  /** Asks GitHub again. Resolves once these are done, or with null when the page closed first. */
  readonly sync: (
    pullRequests: ReadonlyArray<KnownPullRequest>,
    onProgress?: (done: number) => void,
  ) => Promise<LiveSync | null>;
}

export interface LiveSync {
  readonly live: ReadonlyMap<string, LivePullRequest>;
  readonly failed: ReadonlySet<string>;
}

/** GitHub's status, read a few at a time while the calling page is mounted. */
export function usePileLive(): PileLive {
  const [live, setLive] = useState<PileLive["live"]>(() => new Map(reads));
  const [reading, setReading] = useState<PileLive["reading"]>(new Set());
  const [failed, setFailed] = useState<PileLive["failed"]>(new Set());
  const controllerRef = useRef<AbortController | null>(null);
  const startedRef = useRef(new Map<string, string>());

  const run = async (
    pullRequests: ReadonlyArray<KnownPullRequest>,
    fresh: boolean,
    onProgress?: (done: number) => void,
  ): Promise<LiveSync | null> => {
    const signal = controllerRef.current?.signal;
    if (!signal) return null;
    const queue = [...pullRequests];
    const unread = new Set<string>();
    let done = 0;
    setReading((current) => new Set([...current, ...queue.map(({ key }) => key)]));
    const worker = async () => {
      for (let next = queue.shift(); next && !signal.aborted; next = queue.shift()) {
        const { key } = next;
        const read = await readPullRequest(next, fresh, signal).catch(() => null);
        if (signal.aborted) return;
        if (read) {
          reads.set(key, read);
          setLive(new Map(reads));
        } else unread.add(key);
        onProgress?.(++done);
        setFailed((current) => {
          const updated = new Set(current);
          if (read) updated.delete(key);
          else updated.add(key);
          return updated;
        });
        setReading((current) => new Set([...current].filter((entry) => entry !== key)));
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    return signal.aborted ? null : { live: new Map(reads), failed: unread };
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops GitHub reads when the page closes
  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    const started = startedRef.current;
    return () => {
      controller.abort();
      started.clear();
      setReading(new Set());
    };
  }, []);

  const read = (targets: ReadonlyArray<KnownPullRequest>) => {
    const due = targets.filter(({ key, link }) => {
      const { snapshot } = link;
      const updated = snapshot?.updatedAt ?? "";
      const checks = snapshot?.checksState ?? null;
      // Checks finish without the pull request itself being updated.
      const version = `${updated} ${checks}`;
      const before = startedRef.current.get(key);
      if (before === version) return false;
      startedRef.current.set(key, version);
      const held = reads.get(key);
      const synced = Date.parse(snapshot?.syncedAt ?? "") || 0;
      return (
        !held ||
        before !== undefined ||
        held.readAt < (Date.parse(updated) || 0) ||
        (checks !== null && checks !== held.checks && held.readAt < synced)
      );
    });
    if (due.length > 0) void run(due, false);
  };

  return {
    live,
    reading,
    failed,
    read,
    sync: (pullRequests, onProgress) => run(pullRequests, true, onProgress),
  };
}
