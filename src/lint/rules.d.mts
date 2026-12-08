export interface TokenFinding {
  line: number;
  rule: string;
  match: string;
}
export interface TokenRule {
  name: string;
  pattern: RegExp;
  scope?: (path: string) => boolean;
  allow?: (match: string, line?: string, path?: string) => boolean;
  /** The new name for a match (the deprecated-token rule); the finding reads `old → new`. */
  replace?: (match: string) => string | undefined;
}
export declare const ALLOW_MARKER: string;
/** Renamed tokens, old name → new, each an alias for one release. */
export declare const DEPRECATED_TOKENS: Map<string, string>;
/** Renamed utilities, old class → new. */
export declare const DEPRECATED_UTILITIES: Map<string, string>;
export declare function replacementFor(match: string): string | undefined;
export declare const RULES: TokenRule[];
export declare const CONSUMER_RULES: TokenRule[];
export declare const REPO_ONLY_RULES: Map<string, string>;
export declare function decorationRule(scope: (path: string) => boolean): TokenRule;
export declare function lintSource(
  source: string,
  path?: string,
  rules?: TokenRule[],
): TokenFinding[];
export declare function touchesSable(source: string, path?: string): boolean;
export declare function lintAppSource(
  source: string,
  path?: string,
  options?: { all?: boolean; decoration?: (path: string) => boolean },
): TokenFinding[] | null;
export declare const OFF_GRID: RegExp;
export declare const GRID_2PX_MARKER: string;
export declare function offGridPx(match: string): number;
export declare const TEXT_12_MARKER: string;
export declare const TEXT_12_SM_EXCEPTIONS: Map<string, string>;
export declare const OFF_LADDER: RegExp;
export declare const ROOM_MARKER: string;
export declare const PADDING_4_MARKER: string;
export declare const PADDING_4: RegExp;
/** Meaning colours decoration still paints, `path match` → the visible fix. */
export declare const DECORATION_DEBT: Map<string, string>;
/** Folders outside both decoration and meaning, with the reason. */
export declare const MEANING_SCOPE_EXEMPT: Map<string, string>;
