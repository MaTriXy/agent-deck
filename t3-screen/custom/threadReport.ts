/**
 * Reads the useful parts out of an agent's final report: the short result, what it needs from
 * the user, and any table that ranks pull requests by win and risk. Pure text parsing with no
 * model call. Anything it cannot find is left empty rather than guessed.
 */
import { SETTINGS } from "./settings";

export type ReportLevel = "high" | "medium" | "low";

export interface RankedPullRequest {
  /** Lowercase `owner/repo`, or just `repo` when the report did not link the pull request. */
  readonly repository: string;
  readonly number: number;
  /** The report's own plain-language label, when it gave one. */
  readonly label: string | null;
  /** The before → after cell, when the table had one. */
  readonly change: string | null;
  readonly win: ReportLevel | null;
  readonly risk: ReportLevel | null;
}

export interface ThreadReport {
  /** First sentence or two, as plain text. */
  readonly result: string | null;
  /** Caveats the report calls out, as plain text. */
  readonly catches: ReadonlyArray<string>;
  /** Questions and actions waiting on the user, as plain text. */
  readonly needsYou: ReadonlyArray<string>;
  readonly ranked: ReadonlyArray<RankedPullRequest>;
}

const EMPTY: ThreadReport = { result: null, catches: [], needsYou: [], ranked: [] };
const PR_LINK = /https?:\/\/[^/\s)]+\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/iu;
const PR_SHORT = /(?:^|[\s[(])([\w.-]+(?:\/[\w.-]+)?)\s?#(\d+)/u;

export function plainText(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/gu, "")
    .replace(/\[([^\]]+)\]\((?:<[^>]*>|[^)]*)\)/gu, "$1")
    .replace(/[*_]{2,}/gu, "")
    .replace(/`([^`]*)`/gu, "$1")
    .replace(/^#+\s*/gmu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

const LEVELS: ReadonlyArray<ReportLevel> = ["low", "medium", "high"];
const LEVEL = /^\W*(high|medium|low)\b(?:\s*(?:to|or|[-–—/])\s*(high|medium|low)\b)?/iu;

/** A range such as "low to medium" reads as its cautious end: the higher risk, the lower win. */
function level(cell: string | undefined, cautious: "highest" | "lowest"): ReportLevel | null {
  const match = LEVEL.exec(plainText(cell ?? ""));
  if (!match) return null;
  const ranks = [match[1]!, match[2] ?? match[1]!].map((word) =>
    LEVELS.indexOf(word.toLowerCase() as ReportLevel),
  );
  return LEVELS[cautious === "highest" ? Math.max(...ranks) : Math.min(...ranks)]!;
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/gu, "")
    .split(/(?<!\\)\|/u)
    .map((cell) => cell.trim());

function rankedPullRequests(lines: ReadonlyArray<string>): RankedPullRequest[] {
  const found = new Map<string, RankedPullRequest>();
  for (let index = 0; index + 1 < lines.length; index += 1) {
    if (!lines[index]!.trim().startsWith("|") || !/^\s*\|[\s:|-]+\|\s*$/u.test(lines[index + 1]!))
      continue;
    const head = cells(lines[index]!).map((cell) => plainText(cell).toLowerCase());
    const win = head.findIndex((cell) => /^(win|impact|gain)\b/u.test(cell));
    const risk = head.findIndex((cell) => /^risk\b/u.test(cell));
    const change = head.findIndex((cell) => /before|improvement|→/u.test(cell));
    for (index += 2; index < lines.length && lines[index]!.trim().startsWith("|"); index += 1) {
      if (risk < 0 && win < 0) continue;
      const row = cells(lines[index]!);
      const source =
        row.find((cell) => PR_LINK.test(cell)) ?? row.find((cell) => PR_SHORT.test(cell));
      if (!source) continue;
      const link = PR_LINK.exec(source);
      const short = link ? null : PR_SHORT.exec(source);
      const repository = (link ? `${link[1]}/${link[2]}` : short![1]!).toLowerCase();
      const number = Number(link ? link[3] : short![2]);
      const label = plainText(source)
        .replace(/^\W*(?:new:)?\s*[\w./-]*(?:\s[\w./-]+)?\s?#\d+\s*[:–—-]?\s*/iu, "")
        .trim();
      found.set(`${repository}#${number}`, {
        repository,
        number,
        label: label || null,
        change: change < 0 ? null : plainText(row[change] ?? "") || null,
        win: level(row[win], "lowest"),
        risk: level(row[risk], "highest"),
      });
    }
  }
  return [...found.values()];
}

const HEADING = /^\s*(?:#{1,6}\s+(.+?)|\*\*([^*]+?)\*\*:?|[-*]\s+\*\*([^*]+?)\*\*:?)\s*$/u;
const YOU = ["you", ...SETTINGS.names].join("|");
const NEEDS = new RegExp(
  `needs? (?:from )?(?:${YOU})|for you\\b|open questions?|decisions?\\b|your call|waiting on you`,
  "iu",
);
/** Bullets addressed to the user by name, such as "**Alex:** approve the release". */
const ADDRESSED = new RegExp(`^(?:${YOU})$`, "iu");
const CATCH =
  /^(?:downside|catch|caveat|warning|still fails|biggest problem|risk|⚠️?|not verified)/iu;

/** Openers such as "here's the update" say nothing about the outcome. */
const FILLER = /here(?:’|')?s (?:the|your|an?) (?:\w+ )?(?:update|status|summary|report|recap)/iu;

export function parseThreadReport(markdown: string): ThreadReport {
  if (!markdown.trim()) return EMPTY;
  const lines = markdown.replace(/```[\s\S]*?```/gu, "").split(/\r?\n/u);
  const needsYou: string[] = [];
  const catches: string[] = [];
  let inNeeds = false;
  let needsIndent = 0;
  let result: string | null = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("|")) continue;
    const heading = HEADING.exec(line);
    const indent = line.length - line.trimStart().length;
    if (heading) {
      const title = heading[1] ?? heading[2] ?? heading[3] ?? "";
      if (NEEDS.test(title)) {
        inNeeds = true;
        needsIndent = indent;
      } else if (!inNeeds || heading[1] || indent <= needsIndent) inNeeds = false;
      continue;
    }
    const item = /^\s*(?:[-*]|\d+[.)])\s+(.*)$/u.exec(line)?.[1];
    const text = plainText(item ?? trimmed);
    const lead = /^(?:\*\*)([^*]+?):?(?:\*\*):?\s*(.*)$/u.exec(item ?? trimmed);
    if (lead && lead[2] && (NEEDS.test(lead[1]!) || ADDRESSED.test(lead[1]!))) {
      needsYou.push(plainText(lead[2]));
      inNeeds = false;
      continue;
    }
    if (inNeeds) {
      // A sub-list under one item adds to it; a new paragraph ends the section.
      if (item) needsYou.push(text);
      else if (needsYou.length === 0) needsYou.push(text);
      else inNeeds = false;
      if (item) continue;
    }
    if (CATCH.test(plainText(lead?.[1] ?? trimmed))) catches.push(text);
    // The first bullet counts too: some reports open with filler and lead with a "State" bullet.
    if (result === null) {
      result =
        text
          .replace(/^(?:state|status|result):\s*/iu, "")
          .split(/(?<=[.!?])\s+(?=[A-Z])/u)
          .find((part) => !FILLER.test(part)) ?? null;
    }
  }
  const unique = (values: string[]) => [...new Set(values.filter((value) => value.length > 2))];
  return {
    result: result ?? null,
    catches: unique(catches).slice(0, 3),
    needsYou: unique(needsYou).slice(0, 8),
    ranked: rankedPullRequests(lines),
  };
}
