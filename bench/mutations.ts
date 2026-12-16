// The edits. Each takes the file text and the declaration and returns the new file text. Nothing is written to disk.
import ts from 'typescript';
import type { MutationKind } from './types';

export type Decl = ts.FunctionDeclaration | ts.MethodDeclaration;
const cut = (t: string, a: number, b: number, mid = '') => t.slice(0, a) + mid + t.slice(b);

export function findDecl(text: string, path: string, line: number): { sf: ts.SourceFile; d: Decl } | undefined {
  const sf = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  let hit: Decl | undefined;
  (function visit(n: ts.Node) {
    if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) && n.body && n.name && sf.getLineAndCharacterOfPosition(n.name.getStart()).line + 1 === line) hit = n;
    if (!hit) ts.forEachChild(n, visit);
  })(sf);
  return hit && { sf, d: hit };
}

export const MUTATIONS: Record<MutationKind, (text: string, d: Decl) => string> = {
  remove: (t, d) => cut(t, d.getFullStart(), d.getEnd()),
  'remove-unused': (t, d) => cut(t, d.getFullStart(), d.getEnd()),
  'add-param': (t, d) => {
    const ps = d.parameters;
    if (ps.length) return cut(t, ps[ps.length - 1].getEnd(), ps[ps.length - 1].getEnd(), ', __extra: number');
    const open = t.indexOf('(', d.name!.getEnd());
    return cut(t, open + 1, open + 1, '__extra: number');
  },
  'body-edit': (t, d) => cut(t, d.body!.getStart() + 1, d.body!.getStart() + 1, ' void 0; '),
  'add-func': (t) => t + '\nexport function __cgBenchNew(a: number) { return a; }\n',
};

/** A required parameter after an optional, rest or defaulted one is not valid TypeScript, so those functions are skipped for add-param. */
export const canAddParam = (d: Decl) => !d.parameters.some((p) => p.dotDotDotToken || p.questionToken || p.initializer);
