# About this fork

This repository is a fork of [elm/compiler](https://github.com/elm/compiler).
Its `main` branch is upstream `main` plus the changes below.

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
  record. Upstream accepted it and crashed with "Used toAnnotation on a type
  that is not well-formed" once a function's type contained it
  (elm/compiler #2176). This fork reports BAD RECORD EXTENSION at the
  argument and suggests `{}`. The check follows extensions through other
  aliases. Like other errors, it is reported where the alias is written even
  if nothing uses it; that is the one case where this fork rejects a program
  upstream compiles, and upstream fails on any use of such an alias.
- **A truncated file in elm-stuff no longer hangs the compiler.** A build
  that is killed or crashes while writing its cache can leave `i.dat` or
  `d.dat` cut short. Upstream's decoder then waited forever for bytes the
  file did not have, on every later build. It now treats the file as
  corrupt: the build rebuilds what it can or reports CORRUPT CACHE, as it
  already did for other damage. `tests/cache/run` damages each cache file in
  turn and checks this; it runs in `./test` and CI.
- **Compile regression tests.** `tests/compile/run` compiles each program in
  `tests/compile/cases` and compares the compiler's report with the
  `.expected` file beside it; a program without one must compile. It runs in
  `./test` and CI. `tests/compile/run --update ELM` rewrites the expected
  reports after an intended message change.
- **ansi-terminal 1.1.** `Reporting.Doc` handles the underline modes added in
  ansi-terminal 1.1. This is the patch nixpkgs applies to its Elm build.

## Requirements

### The compiler must keep reporting an Elm 0.19 version

Published Elm packages declare the compiler versions they support, almost
always `0.19.0 <= v < 0.20.0`, and the compiler checks its own version against
that range before installing a package. A fork that reports 0.20, or a version
under another name, cannot install any published package.

Other tools depend on the exact version too. The package cache directory is
named after it (`~/.elm/0.19.3/`), and elm-review stops with ELM VERSION
MISMATCH when the compiler's version differs from the `elm-version` in a
project's `elm.json`.

Upstream already released 0.19.3, so reporting 0.19.3 for different code is
ambiguous. **Open decision:** choose how this fork names its versions before
any project or tool depends on it. Until then it reports upstream's 0.19.3.

The version lives in `elm.cabal`. The Nix build derives the package cache
directory from it, and evaluation fails if `reactor/elm.json` or
`nix/smoke/elm.json` names a different `elm-version`.
