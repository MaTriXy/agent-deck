import { part, plural, T, useGT } from "gt-react";

import { ThreadGroupIcon } from "../components/ProjectFavicon";
import { Collapsible, CollapsiblePanel } from "../components/ui/collapsible";
import { useOpenPrLink } from "../lib/openPullRequestLink";
import { cn } from "../lib/utils";
import { useKept } from "./keptState";
import { personAction, type Goal, type GoalState } from "./pile.logic";
import { FoldTrigger, LINK } from "./PullRequestParts";

/** One bar piece per pull request up to here, then one per state. */
const MAX_PIECES = 12;
const LISTED_MERGED = 5;
const STATES: ReadonlyArray<GoalState> = ["merged", "yours", "fix", "review", "progress", "unread"];

export function GoalRow({ goal, onNext }: { goal: Goal; onNext: () => void }) {
  const gt = useGT();
  const [open, setOpen] = useKept(`pile:goal:${goal.id}`, false);
  const count = (state: GoalState) =>
    goal.pullRequests.filter((pullRequest) => pullRequest.state === state).length;
  const { mergedCount, openCount, questionCount, next } = goal;
  const [yours, fixes, reviews, progress, unread] = [
    count("yours"),
    count("fix"),
    count("review"),
    count("progress"),
    count("unread"),
  ];
  const waiting = [
    fixes > 0
      ? gt`${plural({ count: fixes }, { one: part`1 needs a fix`, other: part`${{ count: fixes }} need fixes` })}`
      : null,
    reviews > 0
      ? gt`${plural({ count: reviews }, { one: part`1 needs reviews`, other: part`${{ count: reviews }} need reviews` })}`
      : null,
    progress > 0 ? gt`${{ count: progress }} in progress` : null,
    unread > 0 ? gt`${{ count: unread }} not checked yet` : null,
    questionCount > 0
      ? gt`${plural({ count: questionCount }, { one: part`${{ count: questionCount }} question`, other: part`${{ count: questionCount }} questions` })}`
      : null,
  ].filter((entry) => entry !== null);
  const total = mergedCount + openCount;
  const nextText = () => {
    if (next === null) return null;
    if (next.kind === "question") return gt`Next: answer “${{ title: next.thread.title }}”`;
    const title = next.pullRequest.label;
    return {
      decide: gt`Next: approve “${{ title }}”`,
      merge: gt`Next: merge “${{ title }}”`,
      read: gt`Next: read “${{ title }}”`,
    }[personAction(next.pullRequest) ?? "read"];
  };
  return (
    <li className="border-b py-2 text-sm last:border-b-0">
      <Collapsible open={open} onOpenChange={(value) => setOpen(value)}>
        <FoldTrigger size="line">
          <ThreadGroupIcon icon={goal.icon} className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate font-medium text-foreground">{goal.name}</span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {total === 0 ? (
              <T>No PRs yet</T>
            ) : (
              gt`${{ merged: mergedCount }} of ${{ total }} merged`
            )}
          </span>
        </FoldTrigger>
        <div className="space-y-1.5 pl-6">
          {total === 0 ? null : <Bar goal={goal} count={count} />}
          {yours === 0 && waiting.length === 0 ? null : (
            <p className="text-xs text-muted-foreground">
              {yours === 0 ? null : (
                <span className="font-medium text-foreground">
                  {gt`${plural({ count: yours }, { one: part`${{ count: yours }} needs you`, other: part`${{ count: yours }} need you` })}`}
                </span>
              )}
              {yours > 0 && waiting.length > 0 ? " · " : null}
              {waiting.join(" · ")}
            </p>
          )}
          {next === null ? (
            <p className="text-muted-foreground">
              <T>Nothing needed from you</T>
            </p>
          ) : (
            <button className={cn(LINK, "text-left wrap-anywhere")} onClick={onNext} type="button">
              {nextText()}
            </button>
          )}
        </div>
        <CollapsiblePanel>
          <PullRequests goal={goal} />
        </CollapsiblePanel>
      </Collapsible>
    </li>
  );
}

/** The text beside it says the same, so it is only decoration to a screen reader. */
function Bar({ goal, count }: { goal: Goal; count: (state: GoalState) => number }) {
  const each = goal.pullRequests.length <= MAX_PIECES;
  const pieces = STATES.flatMap((state) => {
    const size = count(state);
    if (size === 0) return [];
    return each
      ? Array.from({ length: size }, (_, index) => ({ key: `${state}${index}`, state, size: 1 }))
      : [{ key: state, state, size }];
  });
  return (
    <div aria-hidden className="flex gap-0.5">
      {pieces.map(({ key, state, size }) => (
        <span
          key={key}
          className={cn(
            "h-1.5 min-w-1.5 rounded-full",
            state === "merged"
              ? "bg-success"
              : state === "yours"
                ? "bg-primary"
                : state === "fix"
                  ? "bg-warning"
                  : "bg-muted-foreground/40",
          )}
          style={{ flex: `${size} 1 0` }}
        />
      ))}
    </div>
  );
}

function PullRequests({ goal }: { goal: Goal }) {
  const gt = useGT();
  const openPrLink = useOpenPrLink();
  const words: Record<GoalState, string> = {
    merged: gt`Merged`,
    yours: gt`Needs you`,
    fix: gt`Needs a fix`,
    review: gt`Needs reviews`,
    progress: gt`In progress`,
    unread: gt`Not checked yet`,
  };
  const hidden = Math.max(0, goal.mergedCount - LISTED_MERGED);
  const shown = hidden > 0 ? goal.pullRequests.slice(0, -hidden) : goal.pullRequests;
  return (
    <ul className="space-y-1.5 pt-2 pl-6 text-xs">
      {shown.map(({ key, url, title, state }) => (
        <li key={key} className="flex items-baseline justify-between gap-3">
          <a
            className={cn(LINK, "min-w-0 truncate first-letter:uppercase")}
            href={url}
            onClick={(event) => openPrLink(event, url)}
          >
            {title}
          </a>
          <span className="shrink-0 text-muted-foreground">{words[state]}</span>
        </li>
      ))}
      {hidden > 0 ? (
        <li className="text-muted-foreground">{gt`${{ count: hidden }} more merged`}</li>
      ) : null}
      {shown.length === 0 ? (
        <li className="text-muted-foreground">
          <T>No PRs yet</T>
        </li>
      ) : null}
    </ul>
  );
}
