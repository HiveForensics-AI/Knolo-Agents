type TrufflehogFinding = {
    DetectorName?: string;
    ExtraData?: Record<string, string>;
};
export type SecretHostSuggestion = {
    /** suggested host name */
    host: string;
    /** evidence file path relative to the scan root or synthetic `detector:<name>` */
    file: string;
    /** evidence line number or `0` for synthetic detector metadata */
    line: number;
    /** one-line evidence snippet */
    snippet: string;
    /** evidence hit count for this host */
    count: number;
};
export type SuggestSecretHostsOptions = {
    /** secret value to search for */
    secretValue: string;
};
declare function extractUrlHosts(snippet: string): string[];
declare function parseTrufflehogJsonLines(stdout: string): TrufflehogFinding[];
declare function collectSuggestionsFromDetectorSource(sourceRoot: string, detectorName: string): SecretHostSuggestion[];
declare function mergeSuggestions(suggestions: SecretHostSuggestion[]): SecretHostSuggestion[];
export declare function suggestHostsForSecret(options: SuggestSecretHostsOptions): Promise<SecretHostSuggestion[]>;
export declare const __test: {
    extractUrlHosts: typeof extractUrlHosts;
    parseTrufflehogJsonLines: typeof parseTrufflehogJsonLines;
    collectSuggestionsFromDetectorSource: typeof collectSuggestionsFromDetectorSource;
    mergeSuggestions: typeof mergeSuggestions;
};
export {};
