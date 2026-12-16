# Breaking-change benchmark

Can a reviewer tell, before merge, that an edit breaks its callers? This measures that on constructed edits, with the
language's own compiler as the judge, and works for any reviewer, not only CodeGraph.

```bash
npm run bench -- <repo> --per-kind 20 --seed 7 [--lang ts|go] [--reviewers codegraph,grep,noop] [--out bench/out]
```

Three stages, joined by JSON files in `--out` (`bench/out` is gitignored):

1. **Mutants** (`generate.ts` -> `mutants.json`). For functions and methods that have callers, one edit at a time, in memory:
   `remove`, `add-param` (a new required parameter) should break the build; `body-edit`, `add-func`, `remove-unused`
   should not. Selection is seeded, so the same repository and seed give the same mutants. The compiler
   (`truth/ts.ts`: a `ts.Program` over the repository's tsconfig, the edited file served from memory) says whether each one
   breaks, and which call sites it binds to the declaration.
2. **Reviewers** (`adapters/`). An adapter reads `mutants.json` and writes `findings-<name>.json`:
   `{ mutantId, verdict: 'breaking' | 'ok', sites: ['file:line'] }`. Included: `codegraph` (`check_change`), `grep`
   (every line that mentions the name), `noop` (always "ok", the floor). To score another tool, write the same JSON by
   whatever means (for example from a bot's review comments on a pull request) and run `score.ts` on it.
3. **Score** (`score.ts`). Per edit kind: how many broken edits were flagged, how many sound edits were flagged
   (false alarms), and whether the flagged lines are the real call sites (recall and precision of sites).

Limits, so the numbers are read correctly:

- TypeScript (the compiler) and Go (the type checker) so far. Python needs its own truth and is not done. Results for Hono and Immer: `docs/BENCH.md`.
- Reproduction on CodeGraph itself (the one the tool was developed on) is a harness check;
  not as a measure of accuracy elsewhere. Run it on repositories nobody tuned on before quoting a number.
- A reviewer that gets only the new text of one file (as `check_change` does) has an easier job than one that must read a
  diff; the adapters say what each is given.
- Edits are mechanical. They show whether a reviewer notices removed functions and changed arity, not whether it notices
  subtle behaviour changes.
