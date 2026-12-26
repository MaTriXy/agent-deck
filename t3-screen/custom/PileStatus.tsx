import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  ClockIcon,
  type LucideIcon,
} from "lucide-react";
import { T, useGT } from "gt-react";

import { cn } from "../lib/utils";
import type { GateReview, ReviewerName } from "./gate.logic";
import type { Light, PilePullRequest, PileStatus, Step } from "./pile.logic";

/** Product names, the same in every language. */
export const MODEL_NAMES: Record<ReviewerName, string> = {
  claude: "Claude",
  codex: "Codex",
  gemini: "Gemini",
  devin: "Devin",
};

/** The steps a row shows before the rest move into its details. */
export const VISIBLE_STEPS = 3;

const LIGHTS: Record<Light, { readonly Icon: LucideIcon; readonly className: string }> = {
  good: { Icon: CircleCheckIcon, className: "text-success-foreground" },
  bad: { Icon: CircleAlertIcon, className: "text-destructive-foreground" },
  busy: { Icon: ClockIcon, className: "text-info-foreground" },
  waiting: { Icon: CircleDashedIcon, className: "text-muted-foreground" },
};

const REVIEW_LIGHTS: Record<GateReview["state"], Light> = {
  clear: "good",
  problems: "bad",
  running: "busy",
  outdated: "waiting",
  missing: "waiting",
};

function StatusLight({ light, text }: { light: Light; text: string }) {
  const { Icon, className } = LIGHTS[light];
  return (
    <li className="flex items-center gap-1">
      <Icon aria-hidden className={cn("size-3.5 shrink-0", className)} />
      <span className={light === "bad" ? "text-foreground" : "text-muted-foreground"}>{text}</span>
    </li>
  );
}

/** Checks, the other models, then the person once there is a decision. Always in that order. */
export function StatusLights({ status }: { status: PileStatus }) {
  const gt = useGT();
  const checks: Record<Light, string> = {
    good: gt`Checks passed`,
    bad: gt`Checks failed`,
    busy: gt`Checks running`,
    waiting: gt`Checks unknown`,
  };
  const review = ({ name: reviewer, state }: GateReview): string => {
    const name = MODEL_NAMES[reviewer];
    return {
      clear: gt`${{ name }} clear`,
      problems: gt`${{ name }} found issues`,
      running: gt`${{ name }} reviewing`,
      outdated: gt`${{ name }} outdated`,
      missing: gt`${{ name }} missing`,
    }[state];
  };
  const { human } = status;
  return (
    <ul aria-label={gt`Status`} className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
      <StatusLight light={status.checks} text={checks[status.checks]} />
      {status.reviews.map((entry) => (
        <StatusLight key={entry.name} light={REVIEW_LIGHTS[entry.state]} text={review(entry)} />
      ))}
      {human === null ? null : (
        <StatusLight
          light={human.decision === "approve" ? "good" : "bad"}
          text={
            human.decision === "approve"
              ? gt`Approved by ${{ name: human.by }}`
              : gt`On hold by ${{ name: human.by }}`
          }
        />
      )}
    </ul>
  );
}

function useStepText() {
  const gt = useGT();
  return (step: Step, now: boolean): string => {
    switch (step.kind) {
      case "problems":
        return gt`Fix what ${{ name: MODEL_NAMES[step.reviewer] }} found`;
      case "review":
        return gt`${{ name: MODEL_NAMES[step.reviewer] }} review`;
      default:
        return {
          held: gt`On hold until you approve it`,
          draft: gt`Finish the draft`,
          failing: gt`Fix failing checks`,
          conflicts: gt`Fix conflicts`,
          behind: gt`Catch up with its base branch`,
          comments: gt`Settle open comments`,
          "changes-requested": gt`Make requested changes`,
          "checks-running": gt`Checks to finish`,
          "checks-unknown": gt`Check results`,
          "merge-unknown": gt`GitHub's conflict check`,
          stacked: gt`Another PR to merge first`,
          incomplete: gt`Read it on GitHub`,
          approve: now ? gt`OK to merge?` : gt`Your approval`,
          merge: gt`Ready to merge`,
        }[step.kind];
    }
  };
}

/** What is left, in order, so the first one is what to do now. */
export function Steps({ steps, from = 0 }: { steps: ReadonlyArray<Step>; from?: number }) {
  const gt = useGT();
  const stepText = useStepText();
  const shown = from === 0 ? steps.slice(0, VISIBLE_STEPS) : steps.slice(from);
  if (shown.length === 0) return null;
  return (
    <ol aria-label={gt`Waiting for`} className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm">
      {shown.map((step, index) => (
        <li
          key={"reviewer" in step ? `${step.kind}:${step.reviewer}` : step.kind}
          className={from + index === 0 ? "font-medium text-foreground" : "text-muted-foreground"}
        >
          {steps.length > 1 ? (
            <span className="tabular-nums">{`${from + index + 1}. `}</span>
          ) : null}
          {stepText(step, from + index === 0)}
        </li>
      ))}
    </ol>
  );
}

export function IncompleteNote() {
  return (
    <p className="text-xs text-warning-foreground">
      <T>The discussion is too long to read in full. A hold or comment may be missing.</T>
    </p>
  );
}

/** What the models think about merging this without a person. It changes nothing yet. */
export function TrialNote({ pullRequest }: { pullRequest: PilePullRequest }) {
  const decision = pullRequest.status?.decision;
  if (!decision) return null;
  return (
    <div className="text-xs wrap-anywhere text-muted-foreground">
      <p className="text-foreground">
        {decision.outcome === "auto" ? (
          <T>Trial only: this could qualify to merge by itself later</T>
        ) : (
          <T>Trial only: a person should decide</T>
        )}
        {decision.kind === "" ? null : ` · ${decision.kind}`}
      </p>
      {decision.reason === "" ? null : <p>{decision.reason}</p>}
    </div>
  );
}
