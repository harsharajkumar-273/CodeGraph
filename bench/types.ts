// The files the three stages of the benchmark pass to each other. Plain JSON, so any reviewer can plug in.

export type MutationKind = 'remove' | 'add-param' | 'body-edit' | 'add-func' | 'remove-unused';

/** One constructed edit, with what the language's compiler says about it. */
export interface Mutant {
  id: string;
  lang: 'ts' | 'go';
  kind: MutationKind;
  /** `file#Qualified.name` of the function the edit targets (empty for add-func). */
  symbol: string;
  name: string;
  path: string;
  /** 1-based line of the declaration in the unmutated file. */
  declLine: number;
  /** The complete new text of `path`. */
  content: string;
  /** Ground truth: the compiler reports errors the unmutated program did not have. */
  truthBreaks: boolean;
  /** Compiler errors new with this edit, `file:line`. */
  truthErrors: string[];
  /** Call sites the compiler binds to the declaration, renumbered by the edit (remove and add-param only). */
  truthSites: string[];
}

export interface MutantSet {
  root: string;
  commit: string | null;
  seed: number;
  perKind: number;
  baselineErrors: number;
  mutants: Mutant[];
}

/** What a reviewer says about one mutant. */
export interface Finding {
  mutantId: string;
  verdict: 'breaking' | 'ok';
  /** Where it says the problem is, `file:line`. */
  sites: string[];
  ms?: number;
}

export interface FindingSet {
  reviewer: string;
  findings: Finding[];
}
