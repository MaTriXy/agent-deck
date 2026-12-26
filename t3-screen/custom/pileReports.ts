import { runAtomCommand, createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { useEffect, useRef, useState } from "react";

import { connectionAtomRuntime } from "../connection/runtime";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { finalReportMessage, pileThreadKey, type PileReport } from "./pile.logic";
import { parseThreadReport } from "./threadReport";

const CONCURRENCY = 3;

/** One read of a thread's latest messages. The server bounds it to the thread's tail. */
const threadMessagesRead = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:orchestration:pile-thread-messages",
  tag: ORCHESTRATION_V2_WS_METHODS.getThreadProjection,
});

// Outlives the page, so coming back reads only the threads that changed.
const parsedReports = new Map<string, PileReport>();

async function loadReport(
  thread: EnvironmentThreadShell,
  signal: AbortSignal,
): Promise<PileReport> {
  const result = await runAtomCommand(
    appAtomRegistry,
    threadMessagesRead,
    {
      environmentId: thread.environmentId,
      input: {
        threadId: thread.id,
        fields: ["messages"],
        acceptPrunedOffWindowMessages: true,
        omitCheckpointFiles: true,
      },
    },
    { signal, reportFailure: false },
  );
  if (result._tag !== "Success") throw new Error("The thread's report could not be read.");
  const message = finalReportMessage(
    result.value.messages.map(({ role, text, streaming, runId, createdAt }) => ({
      role,
      text,
      streaming,
      runId,
      writtenAt: DateTime.toEpochMillis(createdAt),
    })),
    thread.source.activeRunId,
  );
  return {
    updatedAt: thread.updatedAt,
    writtenAt: message?.writtenAt ?? 0,
    report: message === null ? null : parseThreadReport(message.text),
    failed: false,
  };
}

const readAgainLater = (key: string, updatedAt: string): PileReport => ({
  writtenAt: 0,
  report: null,
  ...parsedReports.get(key),
  updatedAt,
  failed: true,
});

/** Reads reports a few at a time. A thread already being read is not started twice. */
function createReportLoader(onChange: () => void) {
  const controller = new AbortController();
  const active = new Set<string>();
  let targets: ReadonlyArray<EnvironmentThreadShell> = [];

  const pump = () => {
    if (controller.signal.aborted) return;
    for (const thread of targets) {
      if (active.size >= CONCURRENCY) return;
      const key = pileThreadKey(thread);
      if (active.has(key) || parsedReports.get(key)?.updatedAt === thread.updatedAt) continue;
      active.add(key);
      void loadReport(thread, controller.signal)
        .catch(() => readAgainLater(key, thread.updatedAt))
        .then((report) => {
          active.delete(key);
          if (controller.signal.aborted) return;
          parsedReports.set(key, report);
          onChange();
          pump();
        });
    }
  };

  return {
    setTargets(next: ReadonlyArray<EnvironmentThreadShell>) {
      targets = next;
      pump();
    },
    /** Reads these again even when nothing seems to have changed. Null when the page closed first. */
    async refresh(
      threads: ReadonlyArray<EnvironmentThreadShell>,
      onProgress: (done: number) => void,
    ): Promise<ReadonlyMap<string, PileReport> | null> {
      const queue = [...threads];
      let done = 0;
      const worker = async () => {
        for (let thread = queue.shift(); thread; thread = queue.shift()) {
          const { updatedAt } = thread;
          const key = pileThreadKey(thread);
          const report = await loadReport(thread, controller.signal).catch(() =>
            readAgainLater(key, updatedAt),
          );
          if (controller.signal.aborted) return;
          parsedReports.set(key, report);
          onProgress(++done);
          onChange();
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
      return controller.signal.aborted ? null : new Map(parsedReports);
    },
    dispose() {
      controller.abort();
      // Reopening the page tries unread reports again.
      for (const [key, report] of parsedReports) if (report.failed) parsedReports.delete(key);
    },
  };
}

type ReportLoader = ReturnType<typeof createReportLoader>;

/** Parsed reports for `targets`, read only while the calling page is mounted. */
export function usePileReports(targets: ReadonlyArray<EnvironmentThreadShell>): {
  readonly reports: ReadonlyMap<string, PileReport>;
  readonly refresh: ReportLoader["refresh"];
} {
  const [reports, setReports] = useState<ReadonlyMap<string, PileReport>>(
    () => new Map(parsedReports),
  );
  const loaderRef = useRef<ReportLoader | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the report loader, whose server reads must stop when the page closes
  useEffect(() => {
    const loader = createReportLoader(() => setReports(new Map(parsedReports)));
    loaderRef.current = loader;
    return () => {
      loaderRef.current = null;
      loader.dispose();
    };
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells that loader which threads the page shows now
  useEffect(() => {
    loaderRef.current?.setTargets(targets);
  }, [targets]);
  const refresh: ReportLoader["refresh"] = async (threads, onProgress) =>
    (await loaderRef.current?.refresh(threads, onProgress)) ?? null;
  return { reports, refresh };
}
