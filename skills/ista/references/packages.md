# Packages and the command line

A package is a folder with a `package.ista`, whose modules import each other by path from it: `/pkg/orders/rules` is `orders/rules.ista`.

```ista
from '/std/package' import Package, Program, Source

const package = Package:
  name: "github.com/acme/leave"
  version: "0.1.0"
  ista: "^0.1"
  license: "UNLICENSED"
  programs:
    "main": Program{main: "/pkg/main", hosts: ["/pkg/host.js", "/lib/shared/host/files.js"]}   # its externs, in JavaScript
    "seed": Program{main: "/pkg/tools/seed"}                                                  # reaches no extern
  links:
    "/lib/forms": Source.Git(url: "github.com/acme/forms", ref: "v1.2.0")
    "/lib/shared": Source.Path(dir: "../shared")
    "/lib/forms:/lib/shared": Source.Symlink(path: "/lib/shared")     # forms uses this same copy
```

A dependency is imported by its mount: `from '/lib/forms/input' import Input`. Never edit `package-lock.ista` or `vendor/`.

| Command | Does |
| --- | --- |
| `ista init` | makes this folder a package |
| `ista check [files]` | reports problems, in what the files import too; of other packages, only in the code used |
| `ista fmt [files]` | rewrites files in the one format |
| `ista test [paths] [--filter text]` | runs the tests |
| `ista run [entry] [--store dir] [--host module.js] [-- args]` | runs `live async fn main()`, or `main(args: Array<String>)`, with the program's `hosts`, or `--host` in their place; on the same store, unfinished work carries on |
| `ista build [entry]` | compiles to a JavaScript module |
| `ista add <mount> <url>`, `remove`, `update` | change dependencies |
| `ista vendor`, `ista verify` | make `vendor/` match the manifest; check it |

**Modules.** `from './x' import a, b as c`, a long list in parentheses; `from './x' import * as x` reads `x.a`, and a method declared away from its type is imported by name:
`from './x' import * as x, trimmed` lets you write `text.trimmed()`. A name starting with `_` is private to its module. Imports may
go round in a circle. Order in a file doesn't matter.
