import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { isElectron } from "../env";
import { useShownThreadRouteTarget } from "../hooks/useShownThreadRouteTarget";
import { useStableCallback } from "../hooks/useStableCallback";
import { requestWorkspaceFocus } from "../lib/workspaceFocus";
import { useQuietThreadShells } from "../state/entities";
import { useEnvironments, usePrimaryEnvironmentId } from "../state/environments";
import { buildThreadRouteParams } from "../threadRoutes";
import { buildDeck, deckTarget, type DeckKey, type DeckThread } from "./deck.logic";
import { connectDeck, publishDeck, readDeck } from "./deckChannel";
import { resolveMachine } from "./machineTint.logic";
import { pileThreadKey } from "./pile.logic";
import { SETTINGS } from "./settings";

/** The pad has four machine keys, and the first is this computer. */
const OTHER_MACHINES = [0, 1, 2].map((index) => SETTINGS.machines[index]?.name ?? null);

/** Lights the macro pad's keys from every connected machine, and opens what a key stands for. */
export function DeckLink() {
  const navigate = useNavigate();
  // Live, because opening a thread has to put out its green light.
  const threads = useQuietThreadShells(true);
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const target = useShownThreadRouteTarget().shownTarget;
  const openKey =
    target?.kind === "server"
      ? pileThreadKey({
          environmentId: target.threadRef.environmentId,
          id: target.threadRef.threadId,
        })
      : null;

  const readLatest = useStableCallback(() => {
    const online = environments.filter(({ connection }) => connection.phase === "connected");
    const named = (wanted: string | null) =>
      online.find(
        ({ environmentId, label }) =>
          resolveMachine({
            environmentId,
            primaryEnvironmentId,
            label,
            machines: SETTINGS.machines,
          })?.key === wanted,
      )?.environmentId ?? null;
    return buildDeck({
      threads,
      machines: [
        online.find(({ environmentId }) => environmentId === primaryEnvironmentId)?.environmentId ??
          null,
        ...OTHER_MACHINES.map(named),
      ],
      now: new Date().toISOString(),
    });
  });
  const open = useStableCallback((thread: DeckThread) => {
    if (pileThreadKey(thread) === openKey) {
      requestWorkspaceFocus({ area: "composer" });
      return;
    }
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams({ environmentId: thread.environmentId, threadId: thread.id }),
    });
  });
  const press = useStableCallback((key: DeckKey | "pile") => {
    const slot = key === "pile" ? null : readDeck()?.[key];
    const thread = slot ? deckTarget(slot, openKey) : null;
    if (thread) open(thread);
    // With nobody waiting, the pile still shows what is left to decide.
    else if (key === "pile" || key === "next") void navigate({ to: "/pile" });
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- sends the lights to the macro pad, which React does not own
  useEffect(() => publishDeck(readLatest));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the connection to the macro pad's helper while the app is open
  useEffect(() => {
    // The macro pad belongs to the desktop app; a test copy in a browser has to ask for it.
    if (!isElectron && localStorage.getItem("t3code.custom.deck") !== "on") return;
    return connectDeck({ press, open });
  }, [press, open]);
  return null;
}
