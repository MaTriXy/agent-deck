import type { Settings } from "./settings.example";

export interface MachineIdentity {
  /** The machine's name in the settings, or "other". */
  readonly key: string;
  readonly emoji: string;
  readonly color: string;
}

const OTHER: MachineIdentity = { key: "other", emoji: "💻", color: "#d98a00" };

/** A whole name inside the label: "Birch", "birch.local" and "Birch-2" match, "Birchwood" does not. */
const named = (name: string, label: string) =>
  new RegExp(`(?:^|[^a-z0-9])${name}(?![a-z])`, "iu").test(label);

/** The machine to show for an environment, or null for the primary one and before its label loads. */
export function resolveMachine(input: {
  readonly environmentId: string | null;
  readonly primaryEnvironmentId: string | null;
  readonly label: string | null;
  readonly machines: Settings["machines"];
}): MachineIdentity | null {
  const { environmentId, primaryEnvironmentId, label, machines } = input;
  if (environmentId === null || environmentId === primaryEnvironmentId || !label?.trim()) {
    return null;
  }
  const known = machines.find(({ name }) => named(name, label));
  return known ? { key: known.name, emoji: known.emoji, color: known.color } : OTHER;
}
