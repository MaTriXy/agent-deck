import { describe, expect, it } from "vite-plus/test";

import { parseThreadReport } from "./threadReport";
import { SETTINGS } from "./settings";

const REPORT = `Everything is checked, so here's the update.

- **State:** still working.
- **⚠️ Incident:** a builder closed Chrome.

| Rank | PR | Before → after | Win | Risk |
|---|---|---|---|---|
| 1 | **New:** [ios#568](https://github.com/Acme/ios/pull/568): feed swipes | 310 → 115 ms | High | Medium |
| 2 | [Games#301](https://github.com/Acme/Games/pull/301): slow games | 29 → 60 fps | High, one game | Low |

**Needs you**
- **Open questions:**
  1. Should off-screen cards show still pictures?

**Safety:** nothing was merged.`;

describe("parseThreadReport", () => {
  it("reads rankings, caveats and questions out of a report", () => {
    const report = parseThreadReport(REPORT);
    expect(report.ranked).toEqual([
      {
        repository: "acme/ios",
        number: 568,
        label: "feed swipes",
        change: "310 → 115 ms",
        win: "high",
        risk: "medium",
      },
      {
        repository: "acme/games",
        number: 301,
        label: "slow games",
        change: "29 → 60 fps",
        win: "high",
        risk: "low",
      },
    ]);
    expect(report.needsYou).toEqual(["Should off-screen cards show still pictures?"]);
    expect(report.catches).toEqual(["⚠️ Incident: a builder closed Chrome."]);
  });

  it("reads items addressed to the user by name", () => {
    expect(
      parseThreadReport(`All done.\n\n**Actions**\n- **${SETTINGS.names[0]!}:** approve #407.`)
        .needsYou,
    ).toEqual(["approve #407."]);
  });

  it("reads a range as its cautious end", () => {
    const row = (cell: string) =>
      parseThreadReport(`| PR | Win | Risk |\n|---|---|---|\n| ios#1 | ${cell} | ${cell} |`)
        .ranked[0];
    for (const cell of ["Low to medium", "Low-medium", "Low/medium"]) {
      expect(row(cell)).toMatchObject({ win: "low", risk: "medium" });
    }
  });

  it("leaves everything empty when there is nothing to read", () => {
    expect(parseThreadReport("")).toEqual({ result: null, catches: [], needsYou: [], ranked: [] });
  });
});
