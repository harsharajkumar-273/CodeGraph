import { describe, expect, it } from 'vitest';
import { lineShifter } from '../lines';
import { score } from '../score';
import type { FindingSet, Mutant, MutantSet } from '../types';

const mutant = (id: string, kind: Mutant['kind'], truthBreaks: boolean, truthSites: string[] = []): Mutant => ({
  id, lang: 'ts', kind, symbol: id, name: id, path: 'a.ts', declLine: 1, content: '', truthBreaks, truthErrors: [], truthSites,
});
const set: MutantSet = {
  root: '.', commit: null, seed: 1, perKind: 1, baselineErrors: 0,
  mutants: [
    mutant('r1', 'remove', true, ['b.ts:3', 'b.ts:9']),
    mutant('r2', 'remove', true, ['b.ts:5']),
    mutant('p1', 'add-param', false),
    mutant('p2', 'add-param', true, ['c.ts:1']),
    mutant('e1', 'body-edit', false),
  ],
};

describe('score', () => {
  it('counts what a known set of findings should count', () => {
    const fs: FindingSet = {
      reviewer: 'test',
      findings: [
        { mutantId: 'r1', verdict: 'breaking', sites: ['b.ts:3', 'b.ts:99'] }, // one right site, one wrong
        { mutantId: 'r2', verdict: 'ok', sites: [] }, // a miss
        { mutantId: 'p1', verdict: 'breaking', sites: [] }, // a false alarm (the compiler is happy)
        // p2 and e1 have no finding: no answer counts as "ok"
      ],
    };
    const s = score(set, fs);
    const k = (name: string) => s.kinds.find((x) => x.kind === name)!;
    expect(k('remove')).toMatchObject({ n: 2, broken: 2, flagged: 1, caught: 1, siteTruth: 3, siteTool: 2, siteHit: 1 });
    expect(k('add-param')).toMatchObject({ n: 2, broken: 1, caught: 0, sound: 1, falseAlarms: 1 });
    expect(k('body-edit')).toMatchObject({ n: 1, flagged: 0, falseAlarms: 0 });
    expect(s.disagreements.map((d) => d.id).sort()).toEqual(['p1', 'p2', 'r2']);
  });

  it('a reviewer that always says ok catches nothing and raises no false alarm', () => {
    const s = score(set, { reviewer: 'noop', findings: set.mutants.map((m) => ({ mutantId: m.id, verdict: 'ok' as const, sites: [] })) });
    expect(s.kinds.reduce((a, k) => a + k.caught, 0)).toBe(0);
    expect(s.kinds.reduce((a, k) => a + k.falseAlarms, 0)).toBe(0);
  });
});

describe('lineShifter', () => {
  const old = ['a', 'b', 'c', 'd', 'e'].join('\n');
  it('keeps lines before the edit, drops lines inside it, moves lines after it', () => {
    const shift = lineShifter('f.ts', old, ['a', 'b', 'e'].join('\n')); // c and d deleted
    expect(shift('f.ts:2')).toBe('f.ts:2');
    expect(shift('f.ts:3')).toBeUndefined();
    expect(shift('f.ts:4')).toBeUndefined();
    expect(shift('f.ts:5')).toBe('f.ts:3');
    expect(shift('other.ts:5')).toBe('other.ts:5');
  });
});
