export function loadRecapStats(root: string, language?: string): Promise<unknown>;
export function startRecapStats(root: string, language?: string): Promise<unknown>;
export function fromCorpus(corpus: unknown, markdown?: string, locale?: string): Record<string, unknown>;
export function extractLetter(markdown: string): {theme: string, quotes: string[]} | null;
