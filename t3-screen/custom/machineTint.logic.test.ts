import { describe, expect, it } from "vite-plus/test";

import { resolveMachine } from "./machineTint.logic";

const MACHINES = [
  { name: "atlas", emoji: "🗺️", color: "#1fa55a" },
  { name: "birch", emoji: "🌳", color: "#2f7bff" },
  { name: "comet", emoji: "☄️", color: "#e0349b" },
];
const resolve = (label: string | null, environmentId: string | null = "remote") =>
  resolveMachine({ environmentId, primaryEnvironmentId: "primary", label, machines: MACHINES });

describe("resolveMachine", () => {
  it.each([
    ["Birch", "birch", "🌳"],
    ["comet", "comet", "☄️"],
    ["Atlas", "atlas", "🗺️"],
    ["ATLAS.local", "atlas", "🗺️"],
    ["birch (ssh)", "birch", "🌳"],
    ["comet-2", "comet", "☄️"],
    ["Alex's Birch", "birch", "🌳"],
    ["Birchwood", "other", "💻"],
    ["build-box", "other", "💻"],
  ])("identifies %s as %s", (label, key, emoji) => {
    expect(resolve(label)).toMatchObject({ key, emoji });
  });

  it("never tints the primary environment, even when its name matches", () => {
    expect(resolve("Birch", "primary")).toBeNull();
  });

  it("shows nothing without a thread or before the label is known", () => {
    expect(resolve("Birch", null)).toBeNull();
    expect(resolve(null)).toBeNull();
    expect(resolve(" ")).toBeNull();
  });
});
