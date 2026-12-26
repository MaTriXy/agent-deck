import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useNavigate } from "@tanstack/react-router";
import { T } from "gt-react";
import { ArrowLeftIcon } from "lucide-react";

import { Button } from "../components/ui/button";
import { openedFromPile, returnToPile } from "./keptState";
import { pileThreadKey } from "./pile.logic";

/** The way back to the same row, shown only in a thread that was opened from the pile. */
export function PileBack({
  environmentId,
  threadId,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
}) {
  const navigate = useNavigate();
  if (!openedFromPile(pileThreadKey({ environmentId, id: threadId }))) return null;
  return (
    <Button
      onClick={() => {
        returnToPile();
        void navigate({ to: "/pile" });
      }}
      size="sm"
      variant="ghost"
    >
      <ArrowLeftIcon />
      <T>The pile</T>
    </Button>
  );
}
