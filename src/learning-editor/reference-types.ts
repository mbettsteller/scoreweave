export type ReferenceEntry = {
  name: string;
  names: readonly string[];
  description: string;
  categories: readonly string[];
  examples: readonly string[];
  preview?: string;
};
