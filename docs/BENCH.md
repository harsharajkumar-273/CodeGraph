# Breaking-change benchmark: TypeScript (Hono, Immer) and Go (Cobra, Gin)

Harness and method: [`bench/README.md`](../bench/README.md). Every edit is made in memory; the TypeScript compiler says whether it
breaks the build and which call sites it binds to the declaration. Reviewers are scored on that, not on anyone's opinion.

Repositories: Hono `5ca49b07` and Immer `a42c121e`, the commits `docs/ORACLE-EVAL.md` used, chosen before this run and not tuned on.
Seed 7, 20 edits per kind (fewer where the repository has fewer candidates). Raw results with every disagreement:
`bench/results/hono-5ca49b07.json`, `bench/results/immer-a42c121e.json`. Reproduce:

```bash
npm run bench -- <hono> --src '^src/' --tsconfig tsconfig.spec.json --per-kind 20 --seed 7
npm run bench -- <immer> --src '^src/' --per-kind 20 --seed 7
```

("caught" = of the edits the compiler says break the build, how many were flagged; "false alarms" = of the edits it says are fine,
how many were flagged. Counts are given because several cells rest on 1 to 5 edits.)

## CodeGraph `check_change`

Hono (compiler: `tsconfig.spec.json`, which includes the tests):

| edit | n | caught | false alarms | site recall | site precision |
|---|---|---|---|---|---|
| remove | 20 | 82% (14/17) | 0% (0/3) | 100% (69/69) | 81% (69/85) |
| add-param | 20 | 100% (18/18) | 100% (2/2) | 100% (53/53) | 67% (53/79) |
| body-edit | 20 | n/a | 0% (0/20) | | |
| add-func | 20 | n/a | 0% (0/20) | | |
| remove-unused | 2 | 0% (0/2) | n/a | | |

Immer (compiler: `tsconfig.json`; its tests are `.js`, which the compiler does not read):

| edit | n | caught | false alarms | site recall | site precision |
|---|---|---|---|---|---|
| remove | 20 | 100% (15/15) | 20% (1/5) | 96% (48/50) | 34% (48/142) |
| add-param | 20 | 100% (19/19) | 100% (1/1) | 100% (44/44) | 14% (44/309) |
| body-edit | 20 | n/a | 0% (0/20) | | |
| add-func | 20 | n/a | 0% (0/20) | | |
| remove-unused | 10 | 0% (0/10) | n/a | | |

## Baselines (same edits)

| | Hono: remove caught / false alarms / site precision | Immer: remove caught / false alarms / site precision |
|---|---|---|
| `check_change` | 82% (14/17) / 0% (0/3) / 81% | 100% (15/15) / 20% (1/5) / 34% |
| grep for the name | 94% (16/17) / 100% (3/3) / 17% | 100% (15/15) / 100% (5/5) / 13% |
| always "ok" | 0% / 0% / n/a | 0% / 0% / n/a |

Grep flags almost any edit that leaves the name mentioned, so it catches everything and cannot tell a breaking edit from a harmless
one; its lines are mostly not calls. The always-"ok" floor catches nothing, as it should.

## What it misses and gets wrong (named, not averaged away)

- **Removing a method that overrides or implements an abstract one** (Hono, all 3 `remove` misses, in
  `src/adapter/aws-lambda/handler.ts`). I checked one, `setCookiesToResult`: calls go through the abstract declaration, so the
  override has no callers CodeGraph attributes to it, yet the compiler rejects the class that no longer implements it. The other two
  were not opened; I assume the same cause. That would be a missing "implements/overrides" link, not a call-resolution error.
- **Removing a function nobody calls** (all 10 in Immer, both in Hono; the compiler says every one of them breaks the build). I opened
  two Immer cases, `getPath` and `proxySet_`: each is used as a value (`loadPlugin(PluginMapSet, { proxyMap_, proxySet_, fixSetContents })`,
  shorthand properties), never called. CodeGraph tracks calls, not references. The other eight and Hono's two were not opened.
- **Name matches through an `any` cast** (Hono `PreparedRegExpRouter.buildAllMatchers`, called as `(this as any).buildAllMatchers()`):
  CodeGraph links the call by name and flags the edit; the compiler cannot bind it and says the build is fine. At runtime that call
  would break, so this is arguably the tool being right and the compiler's truth being blind. Counted as a false alarm anyway.
- **The other false alarms** (Hono `CustomError.getResponse`, Immer `DraftMap.get` and `isModified`) were not investigated.
- **Site precision is understated where callers are in files the compiler does not read.** In Immer, 309 of the 359 sites CodeGraph
  reports that the compiler did not list are in `.js` test files; in Hono, 24 of 42 are in test files whose calls do not bind. The
  true precision is higher than the table says, by an amount this benchmark cannot measure.

## Go: Cobra and Gin

Truth is the Go type checker (`go/types` through `go/packages`, in `bench/truth/go-truth/`): tests are loaded, dependencies are
type-checked from source so one broken package does not hide errors in the packages that import it, and the edited file is
served from memory. Call sites are the calls the checker binds to each declaration. Only files built for linux/amd64 are seen,
the same as CodeGraph's indexer. Cobra `adbc8813` and Gin `0f09c3a9`, the commits `docs/ORACLE-EVAL.md` used; seed 7, 20 edits
per kind. Raw results: `bench/results/cobra-adbc8813.json`, `bench/results/gin-0f09c3a9.json`.

```bash
npm run bench -- <cobra> --lang go --per-kind 20 --seed 7
```

Cobra:

| edit | n | caught | false alarms | site recall | site precision |
|---|---|---|---|---|---|
| remove | 20 | 95% (19/20) | n/a | 100% (239/240) | 100% (239/239) |
| add-param | 20 | 95% (19/20) | n/a | 100% (244/245) | 100% (244/244) |
| body-edit | 20 | n/a | 0% (0/20) | | |
| add-func | 20 | n/a | 0% (0/20) | | |
| remove-unused | 9 | 0% (0/8) | 0% (0/1) | | |

Gin:

| edit | n | caught | false alarms | site recall | site precision |
|---|---|---|---|---|---|
| remove | 20 | 95% (19/20) | n/a | 94% (99/105) | 100% (99/99) |
| add-param | 20 | 100% (19/19) | 0% (0/1) | 100% (105/105) | 100% (105/105) |
| body-edit | 20 | n/a | 0% (0/20) | | |
| add-func | 20 | n/a | 0% (0/20) | | |
| remove-unused | 13 | 0% (0/3) | 0% (0/10) | | |

Grep on the same edits: it catches every `remove` and `add-param` but its lines are 34-46% real call sites (recall 34-35% on
Cobra, 83% on Gin), and it flags all 10 of Gin's harmless `init` removals. The always-"ok" floor catches nothing.

What it misses (every Go miss, opened where marked):

- **Removing a function that is only used as a value** (Cobra `NoArgs` in `Args: NoArgs`; 8 of 8 Cobra `remove-unused`, of
  which I opened `appendIfNotPresent`, `defaultUsageFunc` and `emptyRun`: map entry, returned function, struct field; Gin
  `somefunction`, passed as an argument; Gin's 3 `remove-unused` misses were not opened). The compiler message for every Cobra
  one is `undefined: <name>`. CodeGraph tracks calls, not references: the same gap as Immer's, now in a second language.
- **A method call on a value whose type came from a multi-value return** (Gin `Context.Error`, 6 call sites in
  `context_test.go`, e.g. `c, _ := CreateTestContext(...)` then `c.Error(...)`). Confirmed by reading the code. Cobra's
  `Command.SetArgs`, one site in `flag_groups_test.go`, was not opened.
- Both Go site-recall figures below 100% come from those two cases only.

Go-specific limits:

- Gin's `remove-unused` set is mostly `init` functions (10 of 13), which nobody calls and whose removal is harmless, so its
  "false alarms 0/10" is a weak result. A removal that leaves an import unused is a compile error in Go; I did not check whether
  any Gin edit failed that way (all the Cobra ones failed with `undefined`).
- `add-param` skips functions with unnamed or variadic parameters, `main` and `init` (a named parameter cannot be mixed in).
- Same limits as TypeScript: two repositories, one seed, mechanical edits, no external bot scored.

## What the numbers do not show

- TypeScript and Go; Python is not run. Two repositories per language, one seed. Several cells rest on 1 to 5 edits (listed with counts).
- The edits are mechanical (a removal, a required parameter). A reviewer's ability to notice a subtle behavioural change is not tested.
- `check_change` is given the new text of the edited file; a reviewer reading a pull request diff has a different job. No external
  review bot has been scored: that needs a GitHub organisation, the bots installed and their consent, and is a separate step.
- An early Hono run with `tsconfig.build.json` (which leaves out tests) gave 67% and 100% false alarms; most of that was edits
  in test files the compiler did not read. The harness now skips edits in files the compiler never reads, and the tables above
  use the tests-included config. That correction was made after seeing the first run, so these numbers are a fix verified on the data
  that found it, not a fresh sample; a second seed is the honest check.
