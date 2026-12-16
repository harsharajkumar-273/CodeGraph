// Print the tables again from a finished run without redoing the compiler work: npx tsx bench/rescore.ts <out-dir> [reviewer...]
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { score, table } from './score';
import type { FindingSet, MutantSet } from './types';

const [, , dir, ...names] = process.argv;
const set: MutantSet = JSON.parse(readFileSync(join(dir, 'mutants.json'), 'utf8'));
const all = readdirSync(dir).filter((f) => f.startsWith('findings-')).map((f) => f.slice(9, -5));
console.log(`${set.root} @ ${set.commit?.slice(0, 8)}  seed ${set.seed}, ${set.perKind} per kind, ${set.mutants.length} mutants, ${set.baselineErrors} compiler errors before any edit`);
for (const name of names.length ? names : all) {
  const fs: FindingSet = JSON.parse(readFileSync(join(dir, `findings-${name}.json`), 'utf8'));
  const s = score(set, fs);
  console.log(`\n### ${name}${s.medianMs !== null ? ` (median ${s.medianMs} ms)` : ''}\n\n${table(s)}`);
}
