export interface PatternMetadata {
  readonly title?: string;
  readonly version?: string;
  readonly [tag: string]: string | readonly string[] | undefined;
}
export function getMetadata(source: string): PatternMetadata;
