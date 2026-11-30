# About this fork

This repository is a fork of [elm/compiler](https://github.com/elm/compiler).
Its `main` branch is upstream's 0.19.4 development branch (tag
`0.19.4-beta`, commit `0b0d3f8d`, upstream's latest commit) plus the
changes below. Each compiler bug fix also exists as a standalone commit on
`0b0d3f8d` that changes only the compiler; [docs/upstream-issues.md](docs/upstream-issues.md)
lists them with the issues they fix.

## Differences from upstream

- **Nix build.** `nix build` compiles the compiler from this tree with GHC 9.8
  and the Haskell package versions nixpkgs uses for its own Elm. `./test` runs
  every check: the build, a smoke test that compiles and runs a small program
  in development and `--optimize` modes, and a check that `nix/elm.nix` still
  matches `elm.cabal`. After changing `elm.cabal` or `reactor/elm.json`, run
  `nix/update-generated`. The build works offline: the Elm packages the
  reactor needs are pinned, and `nix/registry-dat/` writes the package index
  (`registry.dat`) for them with the compiler's own binary encoder, because
  this compiler no longer reads the Elm 0.19.1 layout that elm2nix produces.
- **CI.** Mechatron Prime builds the targets in `.mechatron-prime/targets` for
  each push. Upstream's GitHub Actions workflows (automatic issue and pull
  request comments) and its Travis release job are removed, and Actions is
  disabled for this repository, so upstream automation never runs here.
- **Type annotations in `let` that claim too much report an error instead of
  crashing.** When an annotation inside a `let` names a type variable that
  the enclosing definition fixes (for example `y : a` where `y = x` and `x`
  is an argument of an unannotated function), upstream's solver crashed with
  `[rank = N]` and "thread blocked indefinitely in an MVar operation". This
  fork reports a TYPE MISMATCH with a hint explaining the cause and the two
  fixes. When the variable is tied through a structure instead (for example
  `items : List a` where `items = unbox value` and `value : Box b`), the
  error is reported against the definition once generalization reveals it.
  Mismatch reports also name the variables of both sides together, so two
  different variables no longer print with the same letter. This covers
  elm/compiler #1639, #2001, #2013, #2014, #2077, #2100, #2185 and #2301.
- **An ordinary type error no longer turns into a solver crash.** After a
  mismatch, the check that an annotation's variables were generalized
  crashed with `? [rank = 1]` and hid the error (elm/compiler #2066, #2146,
  #2153). Variables already marked as errors are now skipped.
- **An extensible record alias given a non-record extension is an error.**
  `type alias Extensible ext a = { ext | data : a }` applied as
  `Extensible () a` describes a record extending something that is not a
  record. Elm 0.19.3 crashed with "Used toAnnotation on a type that is not
  well-formed" once a function's type contained it (elm/compiler #2176);
  0.19.4-beta compiles that program but crashes reporting any type error
  that involves the alias. This fork reports BAD RECORD EXTENSION at the
  argument and suggests `{}`. The check follows extensions through other
  aliases. Like other errors, it is reported where the alias is written. This
  deliberately rejects programs upstream compiles: 0.19.4-beta compiles one
  that uses such an alias as long as no type error involves it, and both
  0.19.3 and 0.19.4-beta compile one that never uses it. The type is
  malformed either way. It is the one case where this fork rejects a program
  upstream compiles.
- **A truncated file in elm-stuff no longer hangs the compiler.** A build
  that is killed or crashes while writing its cache can leave a file such
  as `d.dat` or `Foo.elmi` cut short (elm/compiler #2367). Upstream's
  decoder then waited forever for bytes the file did not have, on every
  later build. It now treats the file as corrupt: the build rebuilds what it
  can or reports CORRUPT CACHE, as it already did for other damage.
  `tests/cache/run` damages each cache file in turn, four ways, and checks
  this; it runs in `./test` and CI.
- **A build after an interrupted one still reports type errors.** A build
  writes each module's `.elmi` as it compiles it and `d.dat`, the record of
  what it compiled, only at the end. If it is killed in between, the next
  build recompiles a changed module, finds its interface equal to the
  `.elmi` the killed build already wrote, treats it as unchanged, and keeps
  the modules that import it as compiled before, so their type errors are
  missed (elm/compiler #2368). Now `elm-stuff/<version>/building` exists from
  the first module compiled until `d.dat` is written, and a build that finds
  it recompiles every local module once. `tests/cache/interrupted`
  interrupts a build at exactly that point, using a named pipe where a
  module's output goes, and checks this.
- **The first build no longer races with itself over `d.dat`.** When
  `elm-stuff` has no usable `d.dat`, upstream writes a new one in a
  background thread and then builds, writing `d.dat` again at the end. On
  a quick build the two writes race: the build crashes with "resource
  busy (file is locked)", or the first write lands last and erases the
  record of compiled modules, so the next build recompiles everything. The
  first write now finishes before the build starts (present in 0.19.3 and
  0.19.4-beta; no upstream issue yet).
- **Canonicalizing a large module is no longer quadratic.** For every
  `let`, lambda and case branch, upstream merges the names it binds with
  the module's whole environment, every top-level definition and imported
  name, and rebuilds that environment. In a generated module of 1600
  annotated functions, that was over half of the compiler's allocation.
  This fork looks up only the new names and reports shadowing exactly as
  before (8af45b1e, a standalone commit on 0.19.4-beta). Allocation for
  that module falls from 2.29 GB to 1.0 GB, and `tests/perf/growth`
  checks that allocation grows linearly with a module's size (present in
  0.19.3 and 0.19.4-beta; no upstream issue).
- **Recursive functions are generated again.** 0.19.4-beta leaves the first
  definition of every recursive group out of the generated JavaScript, so
  calling a recursive function fails with "ReferenceError: ... is not
  defined" (elm/compiler #2365). This fork generates it, as 0.19.3 did. The
  smoke test runs recursive and mutually recursive functions.
- **Unifying two extensible records that each add a field terminates.**
  0.19.4-beta gave each record's extension its own fields instead of the
  other record's, so checking a program such as
  `resolve : ({ t | f : Float } -> { t | f : Float }) -> Int` applied to
  `hurtHull : { a | hull : Float } -> { a | hull : Float }` grew the
  records until memory ran out (elm/compiler #2370). This fork builds them
  as 0.19.3 did.
- **A definition annotated with a function type alias no longer crashes the
  compiler.** In 0.19.4-beta, a function with arguments whose annotation is
  a parameterized alias of a function type, such as `idInt : Endomorphism Int`
  with `type alias Endomorphism a = a -> a`, made the compiler segfault: the
  arguments were typed from the alias's body without substituting the
  alias's arguments. This fork substitutes them, so such a definition
  compiles and a type error in it is reported as a TYPE MISMATCH. Expanding
  an extensible record alias whose extension is itself a record or an alias
  also looked up already-substituted type variables a second time; it now
  leaves them alone. Both pieces of code are new in 0.19.4-beta (no
  upstream issue). `tests/compile/run` covers both.
- **A type imported both directly and through an alias of it is not
  ambiguous.** 0.19.4-beta reports AMBIGUOUS when one import exposes a
  custom type and another exposes an alias that only renames it, such as
  `import Inner exposing (Thing(..))` with `import Outer exposing (Thing)`
  where `Outer` has `type alias Thing = Inner.Thing`. elm-review 2.16.6's
  `Review.Test` imports `ReviewError` this way, and Elm 0.19.1 to 0.19.3
  compile it. This fork treats names that resolve to the same custom type
  as one type: an alias qualifies when its body is that type applied to the
  alias's own parameters in order, also through chains of such aliases.
  Different types with the same name stay ambiguous, as in 0.19.4-beta, and
  so do record aliases with the same fields and aliases that reorder or fix
  parameters. (0.19.3 accepted some different same-named types depending on
  import order: an explicit `exposing (Thing)` replaced an earlier import of
  the name, while the reverse order was reported as ambiguous.) No upstream
  issue.
- **Compiled code is kept apart from stock Elm's.** The compiler reports
  upstream's version (see Requirements), and stock Elm names its compiled
  caches after the version alone, reusing whatever any compiler of that
  version left there. So this fork names its own after its build as well:
  `elm-stuff/0.19.4-<key>/` for a project and `artifacts-<key>.dat` for
  each package in `~/.elm/0.19.4/packages/`, where the Nix build derives
  the key from the store hash of the compiler's source (builds outside Nix
  use `dev`). Switching between stock Elm and the fork therefore never
  reuses the other's output. Each new build of the fork compiles a project
  and its packages once; old `elm-stuff/0.19.4-*` directories and
  `artifacts-*.dat` files can be deleted at any time. Downloaded package
  sources and the registry stay shared. `tests/cache/separate` checks this.
- **Compile regression tests.** `tests/compile/run` compiles each program in
  `tests/compile/cases` and compares the compiler's report with the
  `.expected` file beside it; a program without one must compile. It runs in
  `./test` and CI. `tests/compile/run --update ELM` rewrites the expected
  reports after an intended message change.
- **ansi-terminal 1.1.** `Reporting.Doc` handles the underline modes added in
  ansi-terminal 1.1. This is the patch nixpkgs applies to its Elm build.

## Requirements

### The compiler reports upstream's version

Published Elm packages declare the compiler versions they support, almost
always `0.19.0 <= v < 0.20.0`, and an application's `elm.json` must name
exactly the compiler's version. Elm-review stops with ELM VERSION MISMATCH
when they differ, and other tools read `elm --version`. So this fork reports
exactly upstream's version, 0.19.4: a project that builds with 0.19.4-beta
builds with the fork unchanged, and can switch back unchanged.

The fork's own label adds build metadata to upstream's version:
`0.19.4-beta+rN-HHHHHH`, where `HHHHHH` is the commit's short hash. Under
semantic-versioning precedence build metadata is ignored, so the label sorts
with upstream's 0.19.4-beta. It names tags, releases and documentation, not
what the compiler reports.

The version lives in `elm.cabal`. The Nix build derives the package cache
directory from it, and evaluation fails if `reactor/elm.json`,
`nix/smoke/elm.json` or `tests/compile/elm.json` names a different
`elm-version`.
