// Go: the Go type checker (go/types through go/packages), by way of a small Go program in `go-truth/`.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Lang } from '../lang';
import type { MutationKind } from '../types';

export interface GoDecl {
  file: string; name: string; recv?: string; line: number; nameLine: number; nameOff: number; start: number; end: number;
  paramsOpen: number; lastParamEnd: number; unnamed: boolean; variadic: boolean; bodyOpen: number; calls: string[];
}

const here = dirname(fileURLToPath(import.meta.url));

/** Builds the Go program once per machine; `go build` is incremental, so this is cheap after the first time. */
function gotruthBin(): string {
  const dir = join(tmpdir(), 'codegraph-bench');
  mkdirSync(dir, { recursive: true });
  const bin = join(dir, 'gotruth');
  execFileSync('go', ['build', '-o', bin, '.'], { cwd: join(here, 'go-truth'), stdio: ['ignore', 'inherit', 'inherit'] });
  return bin;
}

const splice = (buf: Buffer, a: number, b: number, mid = '') => Buffer.concat([buf.subarray(0, a), Buffer.from(mid), buf.subarray(b)]);

export function goLang(root: string): Lang<GoDecl> {
  const bin = gotruthBin();
  const run = (args: string[]) => execFileSync(bin, args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  const decls: GoDecl[] = JSON.parse(run(['decls', root]));
  const files = new Set(decls.map((d) => d.file));
  const tmp = mkdtempSync(join(tmpdir(), 'cgbench-'));
  process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));

  return {
    id: 'go',
    fileRe: /\.go$/,
    errors(over) {
      let out: string;
      if (over) {
        const f = join(tmp, 'over.go');
        writeFileSync(f, over.text);
        out = run(['errors', root, over.path, f]);
      } else out = run(['errors', root]);
      return new Map(Object.entries(JSON.parse(out) as Record<string, string>));
    },
    inProgram: (path) => files.has(path),
    open: (_text, path, line, name) => decls.find((d) => d.file === path && d.name === name && d.bodyOpen >= 0 && (d.line === line || d.nameLine === line)),
    canAddParam: (d) => !d.variadic && !d.unnamed && d.name !== 'main' && d.name !== 'init',
    mutate(kind: MutationKind, text, d) {
      const buf = Buffer.from(text);
      switch (kind) {
        case 'remove':
        case 'remove-unused':
          return splice(buf, d.start, d.end).toString();
        case 'add-param':
          return (d.lastParamEnd ? splice(buf, d.lastParamEnd, d.lastParamEnd, ', __extra int') : splice(buf, d.paramsOpen + 1, d.paramsOpen + 1, '__extra int')).toString();
        case 'body-edit':
          return splice(buf, d.bodyOpen + 1, d.bodyOpen + 1, ' _ = 0; ').toString();
        case 'add-func':
          return text + '\nfunc __cgBenchNew(a int) int { return a }\n';
      }
    },
    callSites: (_path, d) => d.calls,
  };
}

