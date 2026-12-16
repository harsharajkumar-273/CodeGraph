// Reviewer adapters. An adapter is anything that turns (repository, one mutant) into a verdict and the places it points at.
// The three below need nothing outside this repository; a bot's review comments can be imported as findings the same way.
import { Workspace } from '../../packages/cli/src/workspace';
import { lineShifter } from '../lines';
import type { Finding, FindingSet, Mutant, MutantSet } from '../types';

export type Adapter = (set: MutantSet, root: string, log: (s: string) => void) => Promise<FindingSet>;

/** Always says the change is fine: the floor. */
export const noop: Adapter = async (set) => ({ reviewer: 'noop', findings: set.mutants.map((m) => ({ mutantId: m.id, verdict: 'ok', sites: [] })) });

/** CodeGraph's `check_change`, given the new text of the file. */
export const codegraph: Adapter = async (set, root) => {
  const ws = new Workspace(root, 0);
  const findings: Finding[] = [];
  for (const m of set.mutants) {
    const t0 = Date.now();
    const r = await ws.check([{ path: m.path, content: m.content }]);
    findings.push({
      mutantId: m.id, verdict: r.verdict === 'breaking' ? 'breaking' : 'ok',
      sites: r.findings.flatMap((f) => (f.kind === 'public-api-removed' ? [] : f.at)), ms: Date.now() - t0,
    });
  }
  return { reviewer: 'codegraph', findings };
};

/** What a text search hands an agent: every line elsewhere that mentions the name. It cannot judge, so it calls every edit that
 *  leaves a mention behind breaking (that is the point of the baseline). */
export const grep: Adapter = async (set, root) => {
  const snap = await new Workspace(root, 0).current();
  const findings: Finding[] = set.mutants.map((m: Mutant) => {
    if (m.kind === 'add-func' || m.kind === 'body-edit') return { mutantId: m.id, verdict: 'ok' as const, sites: [] };
    const re = new RegExp(`\\b${m.name.replace(/[$]/g, '\\$')}\\b`);
    const shift = lineShifter(m.path, snap.files.get(m.path)!, m.content);
    const sites: string[] = [];
    for (const [f, t] of snap.files) t.split('\n').forEach((l, i) => { if (re.test(l) && !(f === m.path && i + 1 === m.declLine)) sites.push(`${f}:${i + 1}`); });
    const kept = m.kind === 'remove' ? sites.map(shift).filter((k): k is string => !!k) : sites;
    return { mutantId: m.id, verdict: kept.length ? ('breaking' as const) : ('ok' as const), sites: kept.slice(0, 40) };
  });
  return { reviewer: 'grep', findings };
};

export const ADAPTERS: Record<string, Adapter> = { noop, codegraph, grep };
