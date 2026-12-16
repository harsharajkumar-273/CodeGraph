// npx tsx bench/run.ts <repo> [--per-kind 20] [--seed 7] [--reviewers codegraph,grep,noop] [--out bench/out]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ADAPTERS } from './adapters';
import { generate } from './generate';
import { score, table } from './score';

const args = process.argv.slice(2);
const flag = (name: string, d: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : d; };
const repo = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (!repo) { console.error('usage: tsx bench/run.ts <repo> [--per-kind 20] [--seed 7] [--reviewers codegraph,grep,noop] [--lang ts|go] [--src <regex>] [--tsconfig <name>] [--out bench/out]'); process.exit(2); }
const perKind = Number(flag('per-kind', '20'));
const seed = Number(flag('seed', '7'));
const out = resolve(flag('out', 'bench/out'));
mkdirSync(out, { recursive: true });

const log = (s: string) => console.error(s);
const set = await generate(repo, perKind, seed, log, flag('src', '') || undefined, flag('tsconfig', 'tsconfig.json'), flag('lang', 'ts') as 'ts' | 'go');
writeFileSync(join(out, 'mutants.json'), JSON.stringify(set, null, 1));
log(`${set.mutants.length} mutants`);
const results: unknown[] = [];
for (const name of flag('reviewers', 'codegraph,grep,noop').split(',')) {
  const adapter = ADAPTERS[name];
  if (!adapter) throw new Error(`unknown reviewer ${name}`);
  const fs = await adapter(set, resolve(repo), log);
  writeFileSync(join(out, `findings-${name}.json`), JSON.stringify(fs, null, 1));
  const s = score(set, fs);
  results.push(s);
  console.log(`\n### ${name}${s.medianMs !== null ? ` (median ${s.medianMs} ms)` : ''}\n\n${table(s)}`);
  if (s.disagreements.length) console.log(`\ndisagreements with the compiler (${s.disagreements.length}):\n${s.disagreements.map((d) => `  ${d.id}  compiler:${d.truth} said:${d.said}`).join('\n')}`);
}
writeFileSync(join(out, 'results.json'), JSON.stringify({ root: set.root, commit: set.commit, seed, perKind, results }, null, 1));
