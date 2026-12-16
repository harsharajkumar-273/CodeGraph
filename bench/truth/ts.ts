// Ground truth for TypeScript: the compiler, over the repository's own tsconfig, with one file served from memory.
import { dirname, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

export interface TsTruth {
  /** Errors as `file:line` -> message, with `over` (if given) served from memory in place of the file on disk. */
  errors(over?: { path: string; text: string }): Map<string, string>;
  /** Call sites (calls, `new`, JSX) that the compiler binds to the declaration whose name starts at `namePos`. */
  callSitesOf(path: string, namePos: number): string[];
  /** Whether the compiler sees this file at all. An edit to a file it never reads cannot be judged, so it is not a mutant. */
  inProgram(path: string): boolean;
}

export function tsTruth(root: string, configName = 'tsconfig.json'): TsTruth {
  const cfgPath = ts.findConfigFile(root, ts.sys.fileExists, configName);
  if (!cfgPath) throw new Error(`no ${configName} under ${root}`);
  const cfg = ts.parseJsonConfigFileContent(ts.readConfigFile(cfgPath, ts.sys.readFile).config, ts.sys, dirname(cfgPath));
  const rel = (f: string) => relative(root, f).split(sep).join('/');

  function errors(over?: { path: string; text: string }): Map<string, string> {
    const host = ts.createCompilerHost(cfg.options);
    const read = host.readFile.bind(host);
    const abs = over && resolve(root, over.path);
    host.readFile = (f) => (abs && resolve(f) === abs ? over!.text : read(f));
    const sf = host.getSourceFile.bind(host);
    host.getSourceFile = (f, lang, onErr, shouldCreate) => (abs && resolve(f) === abs ? ts.createSourceFile(f, over!.text, lang) : sf(f, lang, onErr, shouldCreate));
    const program = ts.createProgram(cfg.fileNames, cfg.options, host);
    const out = new Map<string, string>();
    for (const d of ts.getPreEmitDiagnostics(program)) {
      if (!d.file || d.start === undefined) continue;
      const line = d.file.getLineAndCharacterOfPosition(d.start).line + 1;
      out.set(`${rel(d.file.fileName)}:${line}`, ts.flattenDiagnosticMessageText(d.messageText, ' '));
    }
    return out;
  }

  let built: { program: ts.Program; checker: ts.TypeChecker; index: Map<ts.Symbol, string[]> } | undefined;
  function base() {
    if (built) return built;
    const program = ts.createProgram(cfg.fileNames, cfg.options);
    const checker = program.getTypeChecker();
    const index = new Map<ts.Symbol, string[]>();
    for (const sf of program.getSourceFiles()) {
      if (sf.isDeclarationFile || !sf.fileName.startsWith(root)) continue;
      (function visit(n: ts.Node) {
        let callee: ts.Node | undefined;
        if (ts.isCallExpression(n) || ts.isNewExpression(n)) callee = n.expression;
        else if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) callee = n.tagName;
        if (callee) {
          const id = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
          let sym = checker.getSymbolAtLocation(id);
          if (sym && sym.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym);
          if (sym) index.set(sym, [...(index.get(sym) ?? []), `${rel(sf.fileName)}:${sf.getLineAndCharacterOfPosition(id.getStart()).line + 1}`]);
        }
        ts.forEachChild(n, visit);
      })(sf);
    }
    return (built = { program, checker, index });
  }

  return {
    errors,
    inProgram: (path) => !!base().program.getSourceFile(resolve(root, path)),
    callSitesOf(path, namePos) {
      const { program, checker, index } = base();
      const sf = program.getSourceFile(resolve(root, path));
      if (!sf) return [];
      const nameNode = (function find(n: ts.Node): ts.Node | undefined {
        return n.getStart(sf) <= namePos && namePos < n.getEnd() && n.getChildCount(sf) === 0 ? n : ts.forEachChild(n, find);
      })(sf);
      const sym = nameNode && checker.getSymbolAtLocation(nameNode);
      return (sym && index.get(sym)) || [];
    },
  };
}
