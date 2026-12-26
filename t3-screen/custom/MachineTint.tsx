import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useLayoutEffect, type CSSProperties } from "react";

import { useComposerDraftStore } from "../composerDraftStore";
import { useShownThreadRouteTarget } from "../hooks/useShownThreadRouteTarget";
import { useEnvironmentLabel, usePrimaryEnvironmentId } from "../state/environments";
import { resolveMachine, type MachineIdentity } from "./machineTint.logic";
import { SETTINGS } from "./settings";
import "./machineTint.css";

export function useMachine(environmentId: EnvironmentId | null) {
  const label = useEnvironmentLabel(environmentId);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const machine = resolveMachine({
    environmentId,
    primaryEnvironmentId,
    label,
    machines: SETTINGS.machines,
  });
  return machine && label ? { ...machine, label } : null;
}

/** Names the machine on an element T3 owns, and gives the styles its color. */
function markMachine(element: HTMLElement, machine: Pick<MachineIdentity, "key" | "color"> | null) {
  element.dataset.machine = machine?.key ?? "none";
  if (machine) element.style.setProperty("--machine-hue", machine.color);
  return () => {
    delete element.dataset.machine;
    element.style.removeProperty("--machine-hue");
  };
}

/** Marks the document with the machine the open thread or draft runs on. */
export function MachineTint() {
  const target = useShownThreadRouteTarget().shownTarget;
  const draftId = target?.kind === "draft" ? target.draftId : null;
  const draftEnvironmentId = useComposerDraftStore((store) =>
    draftId === null ? null : (store.getDraftSession(draftId)?.environmentId ?? null),
  );
  const machine = useMachine(
    target?.kind === "server" ? target.threadRef.environmentId : draftEnvironmentId,
  );
  const key = machine?.key;
  const color = machine?.color;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirrors the open thread's machine onto <html>, which React does not own
  useLayoutEffect(() => {
    if (!key || !color) return;
    return markMachine(document.documentElement, { key, color });
  }, [key, color]);
  return null;
}

/** The badge alone, for a page that shows several machines. The primary one has none. */
export function MachineMark({ environmentId }: { environmentId: EnvironmentId }) {
  const machine = useMachine(environmentId);
  return machine === null ? null : (
    <span
      data-machine={machine.key}
      data-machine-badge={machine.key}
      style={{ "--machine-hue": machine.color } as CSSProperties}
    >
      <span aria-hidden>{machine.emoji}</span>
      <span dir="auto">{machine.label}</span>
    </span>
  );
}

export function MachineBadge({ environmentId }: { environmentId: EnvironmentId }) {
  const machine = useMachine(environmentId);
  const key = machine?.key ?? "none";
  // A thread pop-out copies <html> from the main window, which may show another machine's thread,
  // so its own <body> names the machine instead.
  const markPopout = (element: HTMLSpanElement | null) => {
    const ownerDocument = element?.ownerDocument;
    if (!ownerDocument || ownerDocument === document) return;
    return markMachine(ownerDocument.body, machine);
  };
  return (
    <span ref={markPopout} hidden={machine === null} data-machine-badge={key}>
      <span aria-hidden>{machine?.emoji}</span>
      <span dir="auto">{machine?.label}</span>
    </span>
  );
}
