// TypeScript as a `Lang`: the compiler truth in ts.ts and the edits in mutations.ts.
import ts from 'typescript';
import type { Lang } from '../lang';
import { canAddParam, findDecl, MUTATIONS, type Decl } from '../mutations';
import { tsTruth } from './ts';

export interface TsDecl { sf: ts.SourceFile; d: Decl }

export function tsLang(root: string, tsconfig = 'tsconfig.json'): Lang<TsDecl> {
  const truth = tsTruth(root, tsconfig);
  return {
    id: 'ts',
    fileRe: /\.tsx?$/,
    errors: truth.errors,
    inProgram: truth.inProgram,
    open: (text, path, line) => findDecl(text, path, line),
    canAddParam: (x) => canAddParam(x.d),
    mutate: (kind, text, x) => MUTATIONS[kind](text, x.d),
    callSites: (path, x) => truth.callSitesOf(path, x.d.name!.getStart(x.sf)),
  };
}
