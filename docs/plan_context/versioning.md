# Versioning

## Current decision (owner, 2026-11-27 22:50)

The fork follows upstream's 0.19.4 development branch (tag 0.19.4-beta,
commit 0b0d3f8d). Its version label is the upstream version plus build
metadata: `<upstream version>+rN-HHHHHH`, today `0.19.4-beta+rN-HHHHHH`.
Under semantic-version precedence build metadata is ignored, so the label
sorts with upstream's 0.19.4-beta, which is accurate: the language and every
compatibility rule are upstream's.

The label goes on tags, release names and documentation. The compiler itself
keeps reporting plain `0.19.4`: Elm's version type is three integers, an
application's `elm.json` must name exactly the compiler's version, Cabal
versions cannot carry a suffix, and tools that run `elm --version` may
expect X.Y.Z. So projects, packages, error-message links and tools see stock
Elm 0.19.4, and switching to the fork needs no edits.

Because Elm names its compiled caches after the version alone, the fork
names its own after its build as well (elm-stuff/0.19.4-KEY/ and each
package's artifacts-KEY.dat, where KEY comes from the store hash of the
compiler's source), so it never reuses code stock Elm compiled (commit
62402e24, owner choice 2026-11-27 22:52).

Still open: what N counts (all commits or those since the fork point), and
how the numeric line is labeled.

The rest of this file records the earlier scheme, which this replaces.

## Earlier decision (owner, 2026-11-27 18:50; superseded)

Two lines of releases, each named from the upstream version the fork is
based on, with a `0` appended so it always sorts above that version:

- `X.Y.Z0-bugfixes+rN-HHHHHH`: a branch with only the bug fixes, for anyone
  who wants them without the numeric experiments.
- `X.Y.Z0-numeric+rN-HHHHHH`: the numeric enhancements, on a separate branch
  that always contains the bug-fix branch.

The bug-fix branch is **merged** into the numeric branch, never rebased onto
it (owner, 2026-11-27 18:50). A flake input pins one exact commit and each
consumer build publishes its `rN-HHHHHH` label; a rebase and force-push would
leave pinned commits on no branch, where GitHub may eventually discard them,
and older consumer commits would stop building. Merging keeps every published
commit reachable, so neither branch is ever force-pushed. Released builds are
still tagged, for discoverability.

`N` is a commit count and `HHHHHH` the short commit hash. Based on 0.19.3,
the bug-fix line is `0.19.30-bugfixes+r12-abc123`. Under semantic-version
precedence that sorts above 0.19.3 (30 > 3); the pre-release tag only orders
it below a plain 0.19.30, and build metadata is ignored.

## What the compiler can carry

- `Elm.Version` is three integers, read from `elm.cabal` through
  `Paths_elm`. `elm.json`'s `"elm-version"`, the package cache directory
  (`~/.elm/<version>/`) and the version check against a package's
  `elm-version` range all use that triple. So applications write
  `"elm-version": "0.19.30"`, and published packages (almost all
  `0.19.0 <= v < 0.20.0`) still install. The full string belongs in tags,
  release names and `elm --version`, which today prints only the triple.
- Every link in an error message is built from the version:
  `https://elm-lang.org/<version>/type-annotations`. Under 0.19.30 those
  links would point at pages that do not exist, so they need to keep using
  the upstream version (0.19.3).
- Raising the version changes the reactor's, the smoke test's and the
  compile tests' `elm.json`; the Nix build derives the rest and fails
  evaluation if any of them disagree.

## Open details for the owner

1. **Package cache.** If both lines report 0.19.30 they share
   `~/.elm/0.19.30/`, and artifacts the numeric compiler writes (new AST
   forms, the kernel `Num` package) could collide with the bug-fix
   compiler's. Giving the numeric line the next triple,
   `0.19.31-numeric+rN-HHHHHH`, keeps the caches apart and still sorts above
   the bug-fix release it contains.
2. **Branches and CI.** Mechatron Prime builds pushes to `main`, `master`
   and `yolo` only. Proposed: `main` is the bug-fix line (it holds only bug
   fixes today) and the numeric line is another branch, which then needs CI
   support from the mechatron-prime agent or a second allowed name.
3. **What N counts.** The fleet's `rN` counts commits through the build's
   base. In a fork that could be the full upstream history (thousands) or
   the commits since the fork point; the scheme should say which.
4. **Side effect.** 0.19.30 also sorts above any future upstream 0.19.4
   through 0.19.29.
