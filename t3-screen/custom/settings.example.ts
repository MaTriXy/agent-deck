export interface Settings {
  /** Your names, in lowercase, as agents write them when they need you: "**Alex:** approve it". */
  readonly names: ReadonlyArray<string>;
  /** GitHub accounts, lowercase, whose review notes and approvals count in the pile. */
  readonly githubLogins: ReadonlyArray<string>;
  /**
   * Your other machines, by a word in the name T3 Code shows for them: lowercase letters, digits
   * and dashes. The first three also light the macro pad's machine keys, left to right after this
   * computer.
   */
  readonly machines: ReadonlyArray<{
    readonly name: string;
    readonly emoji: string;
    readonly color: string;
  }>;
  /** A folder with your own tool for judging which pull requests may merge, or null. */
  readonly mergeJudge: string | null;
}

/** Copy this to settings.ts and put in your own name, accounts and machines. */
export const SETTINGS: Settings = {
  names: ["alex"],
  githubLogins: ["alex-dev"],
  machines: [
    { name: "atlas", emoji: "🗺️", color: "#1fa55a" },
    { name: "birch", emoji: "🌳", color: "#2f7bff" },
    { name: "comet", emoji: "☄️", color: "#e0349b" },
  ],
  mergeJudge: null,
};
