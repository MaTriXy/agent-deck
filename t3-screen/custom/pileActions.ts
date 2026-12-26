import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";

import { toastManager } from "../components/ui/toast";
import { newMessageId } from "../lib/utils";
import { readThreadShell } from "../state/entities";
import { pullRequestEnvironment } from "../state/pullRequests";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { humanDecisionComment, reviewSteps, type HumanChoice } from "./gate.logic";
import { readKept, setKept, useKept } from "./keptState";
import type { PilePullRequest, PileThread } from "./pile.logic";
import { MODEL_NAMES } from "./PileStatus";

/** The agent's next job on a pull request, or null when it is not the agent's turn. */
export function agentRequest(pullRequest: PilePullRequest): {
  readonly kind: "reviews" | "fix";
  readonly text: string;
} | null {
  const steps = pullRequest.status?.steps ?? [];
  const missing = (pullRequest.status?.reviews ?? [])
    .filter(({ state }) => state === "missing" || state === "outdated")
    .map(({ name }) => name);
  const reviews = reviewSteps({
    url: pullRequest.url,
    author: pullRequest.author,
    reviewers: missing,
  });
  const first = steps[0]?.kind;
  const afterwards =
    missing.length > 0
      ? `\n\nThen get the missing reviews of the newest version.\n${reviews}`
      : " Don't merge it.";
  const wrong = steps.flatMap((step) => {
    switch (step.kind) {
      case "problems":
        return [`${MODEL_NAMES[step.reviewer]}'s review found problems`];
      case "failing":
        return ["checks are failing"];
      case "conflicts":
        return ["it has conflicts"];
      case "behind":
        return ["it is behind its base branch"];
      case "comments":
        return ["review comments are open"];
      case "changes-requested":
        return ["changes were requested"];
      default:
        return [];
    }
  });
  if (wrong.length > 0)
    return {
      kind: "fix",
      // oxlint-disable-next-line t3code/no-untranslated-copy -- sent to the agent, not shown as interface text
      text: `Please fix ${pullRequest.url}: ${wrong.join("; ")}. Check each finding first and fix the real ones.${afterwards}`,
    };
  if (first === "review" && missing.length > 0)
    return {
      kind: "reviews",
      // oxlint-disable-next-line t3code/no-untranslated-copy -- sent to the agent, not shown as interface text
      text: `Please get the missing reviews of ${pullRequest.url}.\n${reviews}`,
    };
  return null;
}

export const UPDATE_REQUEST =
  "What do you still need from me here? Check the current state of the PRs first, leave out anything already merged or answered, and reply with only the open questions. If there are none, say so.";

const NOTHING_ASKED: ReadonlySet<string> = new Set();

export function usePileActions() {
  const gt = useGT();
  // Kept, so a request sent from the pile also shows as sent in the thread.
  const [asked] = useKept("asked", NOTHING_ASKED);
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const comment = useAtomCommand(pullRequestEnvironment.comment, { reportFailure: false });

  /** Queues a message in the thread. `id` stops the same request being sent twice. */
  const ask = async (thread: PileThread, text: string, id: string) => {
    const threadRef: ScopedThreadRef = {
      environmentId: thread.environmentId,
      threadId: thread.id,
    };
    const shell = readThreadShell(threadRef);
    const already = readKept("asked", NOTHING_ASKED);
    if (!shell || already.has(id)) return;
    setKept("asked", new Set([...already, id]));
    const result = await startTurn({
      environmentId: thread.environmentId,
      input: {
        threadId: thread.id,
        message: { messageId: newMessageId(), role: "user", text, attachments: [] },
        runtimeMode: shell.runtimeMode,
        interactionMode: shell.interactionMode,
        dispatchMode: "queue",
        createdAt: new Date().toISOString(),
      },
    });
    if (result._tag === "Success") {
      toastManager.add({ type: "success", title: gt`Sent to ${{ title: thread.title }}` });
      return;
    }
    const sent = readKept("asked", NOTHING_ASKED);
    setKept("asked", new Set([...sent].filter((entry) => entry !== id)));
    toastManager.add({
      type: "error",
      title: gt`The message wasn't sent`,
      description: gt`Open the thread and try again.`,
    });
  };

  /** Resolves true once GitHub has the decision. */
  const decide = async (pullRequest: PilePullRequest, choice: HumanChoice, note: string) => {
    if (pullRequest.headSha === null) return false;
    const { thread } = pullRequest;
    const result = await comment({
      environmentId: thread.environmentId,
      input: {
        projectId: thread.projectId,
        host: new URL(pullRequest.url).host,
        repository: pullRequest.repository,
        number: pullRequest.number,
        body: humanDecisionComment({ choice, headSha: pullRequest.headSha, note }),
      },
    });
    return result._tag === "Success";
  };

  return { asked, ask, decide };
}
