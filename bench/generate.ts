// Stage 1: make the mutants and ask the compiler which ones break the build.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { Workspace } from '../packages/cli/src/workspace';
import { lineShifter } from './lines';
import type { Lang } from './lang';
import { goLang } from './truth/go';
import { tsLang } from './truth/ts-lang';
import type { MutantSet, Mutant, MutationKind } from './types';

const PLAN: MutationKind[] = ['remove', 'add-param', 'body-edit', 'add-func', 'remove-unused'];

export async function generate(repo: string, perKind: number, seed: number, log: (s: string) => void = () => {}, srcPattern?: string, tsconfig = 'tsconfig.json', langId: 'ts' | 'go' = 'ts'): Promise<MutantSet> {
  const root = resolve(repo);
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const shuffle = <T>(xs: T[]) => xs.map((x) => [rnd(), x] as const).sort((a, b) => a[0] - b[0]).map((p) => p[1]);

  const lang: Lang<any> = langId === 'go' ? goLang(root) : tsLang(root, tsconfig);
  const src = new RegExp(srcPattern ?? (langId === 'go' ? '.' : 'packages/.*/src/'));
  const snap = await new Workspace(root, 0).current();
  const g = snap.index.graph;
  const base = lang.errors();
  log(`baseline: ${snap.files.size} files, ${base.size} compiler errors already present`);

  const funcs = g.nodes(['function', 'method']).filter((n) => n.file && n.startLine && src.test(n.file) && lang.fileRe.test(n.file) && !n.qualifiedName?.includes('.<'));
  const callers = (id: string) => g.incoming(id, ['calls']).length;
  const called = shuffle(funcs.filter((n) => callers(n.id) > 0));
  const uncalled = shuffle(funcs.filter((n) => callers(n.id) === 0 && n.kind === 'function' && n.exported === false));
  const pool: Record<MutationKind, typeof funcs> = { remove: called, 'add-param': called, 'body-edit': called, 'add-func': called, 'remove-unused': uncalled };

  const mutants: Mutant[] = [];
  for (const kind of PLAN) {
    let done = 0;
    for (const n of pool[kind]) {
      if (done >= perKind) break;
      const path = n.file!;
      if (!lang.inProgram(path)) continue;
      const text = snap.files.get(path)!;
      const found = lang.open(text, path, n.startLine!, n.name);
      if (!found || (kind === 'add-param' && !lang.canAddParam(found))) continue;
      const content = lang.mutate(kind, text, found);
      const errs = lang.errors({ path, text: content });
      const truthErrors = [...errs.keys()].filter((k) => !base.has(k) || base.get(k) !== errs.get(k));
      // The call sites are what the compiler binds to the declaration in the unmutated program: the error lines are a poor list
      // of them, because a missing import hides every use of the name behind one error at the import.
      const shift = lineShifter(path, text, content);
      const siteKind = kind === 'remove' || kind === 'add-param';
      const truthSites = siteKind ? lang.callSites(path, found).map(shift).filter((k): k is string => !!k) : [];
      mutants.push({
        id: `${kind}:${path}#${n.qualifiedName ?? n.name}`, lang: lang.id, kind, symbol: `${path}#${n.qualifiedName}`, name: n.name, path, declLine: n.startLine!,
        content, truthBreaks: truthErrors.length > 0, truthErrors, truthSites,
      });
      done++;
    }
  }
  let commit: string | null = null;
  try { commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a git checkout */ }
  return { root: repo, commit, seed, perKind, baselineErrors: base.size, mutants };
}
