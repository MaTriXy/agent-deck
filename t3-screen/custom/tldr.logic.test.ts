import type { EnvironmentThreadShell, ThreadStructure } from "@t3tools/client-runtime/state/models";
import { describe, expect, it } from "vite-plus/test";

import { buildTldr, selectReportItemId } from "./tldr.logic";

const REPORT = `The new instructions work. ${"More detail about how it went. ".repeat(8)}

**Downside:** six replies dropped something.

**Needs you**
- Open the pull requests?
- Delete the test files?
- Use the faster machine?
- Keep the old name?`;

const shell = (fields: object) =>
  ({
    runtime: null,
    latestRun: { status: "completed" },
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingBackgroundTasks: [],
    pullRequests: [],
    source: {},
    ...fields,
  }) as unknown as EnvironmentThreadShell;
const running = { runtime: { status: "running", activityStartedAt: null } };

describe("buildTldr", () => {
  it("summarizes a finished thread and keeps what it asks for", () => {
    const tldr = buildTldr(shell({}), REPORT);
    expect(tldr).toMatchObject({
      state: "done",
      result: "The new instructions work.",
      resultIsOlder: false,
      catches: ["six replies dropped something."],
    });
    expect(tldr.report?.needsYou).toHaveLength(4);
  });

  it("leaves out a short reply, which is already quick to read", () => {
    expect(buildTldr(shell({}), "Done. It is live.")).toMatchObject({ result: null, report: null });
  });

  it("marks the result as older while running and drops its old questions", () => {
    expect(buildTldr(shell({ ...running, runningSubagentCount: 2 }), REPORT)).toMatchObject({
      state: "running",
      agents: 2,
      resultIsOlder: true,
      report: null,
    });
  });

  it("reports requests and failures without a report", () => {
    expect(buildTldr(shell({ ...running, hasPendingApprovals: true }), null)).toMatchObject({
      state: "running",
      request: "approval",
    });
    expect(
      buildTldr(shell({ runtime: { status: "failed" }, source: { lastError: "No disk" } }), null),
    ).toMatchObject({ state: "failed", error: "No disk" });
  });
});

it("picks the final message of the latest completed run", () => {
  const row = (id: string, runId: string, extra: object = {}) => ({
    visibility: "local",
    item: { id, runId, type: "assistant_message", streaming: false, ...extra },
  });
  const thread = {
    runs: [
      { id: "a", status: "completed" },
      { id: "b", status: "running" },
    ],
    visibleTurnItems: [
      row("a1", "a"),
      row("a2", "a"),
      row("a3", "a", { phase: "commentary" }),
      row("b1", "b"),
    ],
  } as unknown as ThreadStructure;
  expect(selectReportItemId(thread)).toBe("a2");
});
