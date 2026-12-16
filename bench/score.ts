// Stage 3: compare a reviewer's findings with the compiler's truth.
import type { FindingSet, MutantSet, MutationKind } from './types';

export interface KindScore {
  kind: MutationKind; n: number; broken: number; flagged: number; caught: number; sound: number; falseAlarms: number;
  siteTruth: number; siteTool: number; siteHit: number;
}
export interface Score { reviewer: string; kinds: KindScore[]; disagreements: { id: string; truth: 'breaks' | 'ok'; said: string }[]; medianMs: number | null }

export function score(set: MutantSet, fs: FindingSet): Score {
  const by = new Map(fs.findings.map((f) => [f.mutantId, f]));
  const kinds = new Map<MutationKind, KindScore>();
  const disagreements: Score['disagreements'] = [];
  for (const m of set.mutants) {
    const f = by.get(m.id) ?? { mutantId: m.id, verdict: 'ok' as const, sites: [] }; // no answer is "ok"
    const k = kinds.get(m.kind) ?? { kind: m.kind, n: 0, broken: 0, flagged: 0, caught: 0, sound: 0, falseAlarms: 0, siteTruth: 0, siteTool: 0, siteHit: 0 };
    kinds.set(m.kind, k);
    const flagged = f.verdict === 'breaking';
    k.n++;
    if (flagged) k.flagged++;
    if (m.truthBreaks) { k.broken++; if (flagged) k.caught++; } else { k.sound++; if (flagged) k.falseAlarms++; }
    if (m.kind === 'remove' || m.kind === 'add-param') {
      k.siteTruth += m.truthSites.length;
      k.siteTool += f.sites.length;
      k.siteHit += f.sites.filter((s) => m.truthSites.includes(s)).length;
    }
    if (m.truthBreaks !== flagged) disagreements.push({ id: m.id, truth: m.truthBreaks ? 'breaks' : 'ok', said: f.verdict });
  }
  const ms = fs.findings.map((f) => f.ms).filter((x): x is number => typeof x === 'number').sort((a, b) => a - b);
  return { reviewer: fs.reviewer, kinds: [...kinds.values()], disagreements, medianMs: ms.length ? ms[Math.floor(ms.length / 2)] : null };
}

const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}% (${a}/${b})` : 'n/a');

export function table(s: Score): string {
  const rows = ['| edit | n | compiler: broken | flagged | caught | false alarms | site recall | site precision |', '|---|---|---|---|---|---|---|---|'];
  for (const k of s.kinds) {
    const sites = k.kind === 'remove' || k.kind === 'add-param';
    rows.push(`| ${k.kind} | ${k.n} | ${k.broken} | ${k.flagged} | ${pct(k.caught, k.broken)} | ${pct(k.falseAlarms, k.sound)} | ${sites ? pct(k.siteHit, k.siteTruth) : ''} | ${sites ? pct(k.siteHit, k.siteTool) : ''} |`);
  }
  return rows.join('\n');
}
