// What the generator needs from a language: find a declaration, edit it, and ask that language's own compiler what broke.
import type { MutationKind } from './types';

export interface Lang<D = unknown> {
  id: 'ts' | 'go';
  /** Source files worth mutating. */
  fileRe: RegExp;
  /** Compiler errors as `file:line` -> message, with `over` served in place of the file on disk. */
  errors(over?: { path: string; text: string }): Map<string, string>;
  /** Whether the compiler reads this file at all. An edit it cannot judge is not a mutant. */
  inProgram(path: string): boolean;
  /** The declaration of the function the graph calls `name`, at `line` of `path`. */
  open(text: string, path: string, line: number, name: string): D | undefined;
  canAddParam(d: D): boolean;
  mutate(kind: MutationKind, text: string, d: D): string;
  /** Call sites the compiler binds to this declaration, `file:line`, numbered as in the unmutated file. */
  callSites(path: string, d: D): string[];
}
