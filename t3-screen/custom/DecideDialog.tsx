import { T, useGT } from "gt-react";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Textarea } from "../components/ui/textarea";
import type { HumanChoice } from "./gate.logic";
import type { PilePullRequest } from "./pile.logic";
import { StatusLights, TrialNote } from "./PileStatus";

/** `changed` and `gone`: GitHub no longer shows what the person was looking at. */
export type DecideResult = "saved" | "failed" | "unchecked" | "changed" | "gone" | "incomplete";

export type Answer = "approve" | "hold";

/** Confirms a person's answer on one pull request and records it. It never merges. */
export function DecideDialog({
  pullRequest,
  answer,
  onClose,
  onDecide,
}: {
  /** The version on screen. It is replaced when a check finds a newer one. */
  pullRequest: PilePullRequest;
  answer: Answer;
  onClose: () => void;
  onDecide: (choice: HumanChoice, note: string) => Promise<DecideResult>;
}) {
  const gt = useGT();
  const hold = answer === "hold";
  const [similar, setSimilar] = useState(false);
  const [noteOpen, setNoteOpen] = useState(hold);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<DecideResult | null>(null);
  const problem =
    result === null || result === "saved"
      ? null
      : {
          failed: gt`GitHub didn't accept the comment. Try again.`,
          unchecked: gt`Couldn't check this PR on GitHub, so nothing was posted. Try again.`,
          changed: gt`This PR changed, so nothing was posted. Look at its new status, then answer again.`,
          incomplete: gt`The discussion is too long to read in full here, so nothing was posted. Answer on GitHub.`,
          gone: gt`This PR is already merged or closed. Nothing was posted.`,
        }[result];
  const post = async () => {
    setSaving(true);
    setResult(null);
    const outcome = await onDecide(hold ? "hold" : similar ? "similar" : "once", note);
    if (outcome === "saved") return onClose();
    setResult(outcome);
    setSaving(false);
  };
  const { label, title, change, status } = pullRequest;
  const name = label.charAt(0).toUpperCase() + label.slice(1);
  return (
    <Dialog open onOpenChange={(open) => (open || saving ? undefined : onClose())}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            <span className="wrap-anywhere">
              {hold ? gt`Hold “${{ name }}”?` : gt`Approve “${{ name }}”?`}
            </span>
          </DialogTitle>
          <DialogDescription>
            {`${pullRequest.repository.split("/").at(-1)!} #${pullRequest.number}`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 px-6 pb-6 text-sm">
          {title === label && change === null ? null : (
            <div className="space-y-1 wrap-anywhere">
              {title === label ? null : <p>{title}</p>}
              {change === null ? null : (
                <p className="text-muted-foreground tabular-nums">{change}</p>
              )}
            </div>
          )}
          {status ? <StatusLights status={status} /> : null}
          <TrialNote pullRequest={pullRequest} />
          {hold ? null : (
            <label className="flex cursor-pointer items-start gap-2.5">
              <Checkbox
                checked={similar}
                className="mt-0.5"
                disabled={saving}
                onCheckedChange={(checked) => setSimilar(checked)}
              />
              <span>
                <span className="block">
                  <T>Similar changes are fine too</T>
                </span>
                <span className="block text-xs text-muted-foreground">
                  <T>Used as an example for future suggestions.</T>
                </span>
              </span>
            </label>
          )}
          {noteOpen ? (
            <label className="block space-y-1.5">
              <span className="font-medium">
                {hold ? <T>What should change first? (optional)</T> : <T>Note (optional)</T>}
              </span>
              <Textarea
                autoFocus
                disabled={saving}
                maxLength={300}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
          ) : (
            <Button onClick={() => setNoteOpen(true)} size="sm" variant="ghost-muted">
              <PlusIcon />
              <T>Add a note</T>
            </Button>
          )}
          <p className="text-xs text-muted-foreground">
            {hold ? (
              <T>This posts your hold on GitHub. It stays until you approve.</T>
            ) : (
              <T>This posts your approval on GitHub. It doesn't merge.</T>
            )}
          </p>
          {problem === null ? null : (
            <p className="text-warning-foreground" role="alert">
              {problem}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button disabled={saving} onClick={onClose} variant="ghost">
            <T>Cancel</T>
          </Button>
          <Button
            disabled={saving || result === "gone" || result === "incomplete"}
            onClick={() => void post()}
          >
            {saving ? <T>Posting…</T> : hold ? <T>Hold</T> : <T>Approve</T>}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
