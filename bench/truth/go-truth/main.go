// Ground truth for Go, from the Go type checker (go/types through go/packages).
//
//	gotruth decls  <repo>                            every function and method with its byte offsets and the call sites bound to it
//	gotruth errors <repo> [<relpath> <textfile>]     type and parse errors as {"file:line": "message"}, with one file replaced
//
// Tests are loaded too, and so are all dependencies from source, so an error in one package does not hide the errors of
// the packages that import it (the same reason the TypeScript truth uses the whole program).
package main

import (
	"encoding/json"
	"fmt"
	"go/ast"
	"go/types"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"golang.org/x/tools/go/packages"
)

type decl struct {
	File         string   `json:"file"`
	Name         string   `json:"name"`
	Recv         string   `json:"recv,omitempty"`
	Line         int      `json:"line"`     // line of the `func` keyword
	NameLine     int      `json:"nameLine"` // line of the name
	NameOff      int      `json:"nameOff"`
	Start        int      `json:"start"` // including a doc comment
	End          int      `json:"end"`
	ParamsOpen   int      `json:"paramsOpen"`
	LastParamEnd int      `json:"lastParamEnd"` // 0 when there are no parameters
	Unnamed      bool     `json:"unnamed"`      // some parameter has no name, so a named one cannot be added
	Variadic     bool     `json:"variadic"`
	BodyOpen     int      `json:"bodyOpen"` // -1 when there is no body
	Calls        []string `json:"calls"`
}

func main() {
	if len(os.Args) < 3 {
		fail(fmt.Errorf("usage: gotruth decls|errors <repo> ..."))
	}
	root, err := filepath.Abs(os.Args[2])
	fail(err)
	cfg := &packages.Config{
		Mode:  packages.NeedName | packages.NeedFiles | packages.NeedCompiledGoFiles | packages.NeedImports | packages.NeedDeps | packages.NeedTypes | packages.NeedSyntax | packages.NeedTypesInfo,
		Dir:   root,
		Tests: true,
	}
	if os.Args[1] == "errors" && len(os.Args) == 5 {
		text, err := os.ReadFile(os.Args[4])
		fail(err)
		cfg.Overlay = map[string][]byte{filepath.Join(root, os.Args[3]): text}
	}
	pkgs, err := packages.Load(cfg, "./...")
	fail(err)
	rel := func(abs string) (string, bool) {
		r, err := filepath.Rel(root, abs)
		if err != nil || strings.HasPrefix(r, "..") {
			return "", false
		}
		return filepath.ToSlash(r), true
	}
	switch os.Args[1] {
	case "errors":
		out := map[string]string{}
		packages.Visit(pkgs, nil, func(p *packages.Package) {
			for _, e := range p.Errors {
				f, l := splitPos(e.Pos)
				if f == "" {
					continue
				}
				if r, ok := rel(f); ok {
					f = r
				}
				out[fmt.Sprintf("%s:%d", f, l)] = e.Msg
			}
		})
		emit(out)
	case "decls":
		emit(decls(pkgs, rel))
	default:
		fail(fmt.Errorf("unknown command %s", os.Args[1]))
	}
}

func decls(pkgs []*packages.Package, rel func(string) (string, bool)) []decl {
	byKey := map[string]*decl{} // file:nameOffset
	var list []*decl
	seenFile := map[string]bool{}
	for _, pkg := range pkgs {
		for _, f := range pkg.Syntax {
			tf := pkg.Fset.File(f.Pos())
			path, ok := rel(tf.Name())
			if !ok || seenFile[path] {
				continue
			}
			seenFile[path] = true
			for _, d := range f.Decls {
				fd, ok := d.(*ast.FuncDecl)
				if !ok {
					continue
				}
				start := fd.Pos()
				if fd.Doc != nil {
					start = fd.Doc.Pos()
				}
				p := &decl{File: path, Name: fd.Name.Name, Line: pkg.Fset.Position(fd.Pos()).Line, NameLine: pkg.Fset.Position(fd.Name.Pos()).Line,
					NameOff: tf.Offset(fd.Name.Pos()), Start: tf.Offset(start), End: tf.Offset(fd.End()), ParamsOpen: tf.Offset(fd.Type.Params.Opening), BodyOpen: -1, Calls: []string{}}
				if fd.Body != nil {
					p.BodyOpen = tf.Offset(fd.Body.Lbrace)
				}
				if fd.Recv != nil && len(fd.Recv.List) > 0 {
					t := fd.Recv.List[0].Type
					if s, ok := t.(*ast.StarExpr); ok {
						t = s.X
					}
					if ix, ok := t.(*ast.IndexExpr); ok {
						t = ix.X
					}
					if id, ok := t.(*ast.Ident); ok {
						p.Recv = id.Name
					}
				}
				if n := len(fd.Type.Params.List); n > 0 {
					p.LastParamEnd = tf.Offset(fd.Type.Params.List[n-1].End())
					for _, fl := range fd.Type.Params.List {
						if len(fl.Names) == 0 {
							p.Unnamed = true
						}
						if _, ok := fl.Type.(*ast.Ellipsis); ok {
							p.Variadic = true
						}
					}
				}
				byKey[fmt.Sprintf("%s:%d", path, p.NameOff)] = p
				list = append(list, p)
			}
		}
	}
	seenCall := map[string]bool{}
	for _, pkg := range pkgs {
		for _, f := range pkg.Syntax {
			path, ok := rel(pkg.Fset.File(f.Pos()).Name())
			if !ok {
				continue
			}
			ast.Inspect(f, func(n ast.Node) bool {
				call, ok := n.(*ast.CallExpr)
				if !ok {
					return true
				}
				id, sel := callee(call.Fun)
				var obj types.Object
				at := id
				if id != nil {
					obj = pkg.TypesInfo.Uses[id]
				} else if sel != nil {
					at = sel.Sel
					if s, ok := pkg.TypesInfo.Selections[sel]; ok {
						obj = s.Obj()
					} else {
						obj = pkg.TypesInfo.Uses[sel.Sel]
					}
				}
				fn, ok := obj.(*types.Func)
				if !ok || at == nil {
					return true
				}
				fn = fn.Origin()
				dp := pkg.Fset.Position(fn.Pos())
				dpath, ok := rel(dp.Filename)
				if !ok {
					return true
				}
				target := byKey[fmt.Sprintf("%s:%d", dpath, dp.Offset)]
				if target == nil {
					return true
				}
				cp := pkg.Fset.Position(at.Pos())
				site := fmt.Sprintf("%s:%d", path, cp.Line)
				dedupe := fmt.Sprintf("%s:%d:%d>%s", path, cp.Line, cp.Column, target.File+fmt.Sprint(target.NameOff))
				if seenCall[dedupe] {
					return true
				}
				seenCall[dedupe] = true
				target.Calls = append(target.Calls, site)
				return true
			})
		}
	}
	out := make([]decl, 0, len(list))
	for _, p := range list {
		sort.Strings(p.Calls)
		out = append(out, *p)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].File != out[j].File {
			return out[i].File < out[j].File
		}
		return out[i].NameOff < out[j].NameOff
	})
	return out
}

func callee(fun ast.Expr) (*ast.Ident, *ast.SelectorExpr) {
	for {
		switch f := fun.(type) {
		case *ast.ParenExpr:
			fun = f.X
		case *ast.IndexExpr:
			fun = f.X
		case *ast.IndexListExpr:
			fun = f.X
		case *ast.Ident:
			return f, nil
		case *ast.SelectorExpr:
			return nil, f
		default:
			return nil, nil
		}
	}
}

var posRe = regexp.MustCompile(`^(.*):(\d+)(?::\d+)?$`)

// splitPos reads "file:line:col" or "file:line"; "-" and anything else has no position.
func splitPos(pos string) (string, int) {
	m := posRe.FindStringSubmatch(pos)
	if m == nil {
		return "", 0
	}
	line, _ := strconv.Atoi(m[2])
	return m[1], line
}

func emit(v any) {
	enc := json.NewEncoder(os.Stdout)
	fail(enc.Encode(v))
}

func fail(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
