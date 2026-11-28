# Upstream issues fixed in this fork

Each row is an open elm/compiler issue whose own program was compiled with
Elm 0.19.2 (the release in nixpkgs), with elm/compiler `main` at `1c278bf5`
(the fork point, which was also upstream's latest commit on 2026-11-27),
and with the build of every commit in this fork. "Fixed by" is the first
commit whose build reports the error instead of crashing; every later
commit does too. A module header was added to snippets that had none, and
nothing else was changed.

The upstream builds include one patch, `779ac7e7`, which only lets the
compiler build against ansi-terminal 1.1 (the patch nixpkgs applies to its
Elm); it does not touch type checking.

| Issue | Elm 0.19.2 and `main` (`1c278bf5`) | This fork | Fixed by | Regression test |
|---|---|---|---|---|
| [#1639](https://github.com/elm/compiler/issues/1639) | crash, `a [rank = 2]` | TYPE MISMATCH | [`7c40401b`](https://github.com/pmarreck/elm-compiler/commit/7c40401b5101de0c7615771e7b1e05cb93a7dafb) | `LetAnnotationEscapeTuple` (same form) |
| [#2013](https://github.com/elm/compiler/issues/2013) | crash, `h [rank = 1]` | TYPE MISMATCH | [`7c40401b`](https://github.com/pmarreck/elm-compiler/commit/7c40401b5101de0c7615771e7b1e05cb93a7dafb) | `LetAnnotationEscapeLambda` (same pattern) |
| [#2014](https://github.com/elm/compiler/issues/2014) | crash, `h [rank = 2]` (all three programs) | TYPE MISMATCH | [`7c40401b`](https://github.com/pmarreck/elm-compiler/commit/7c40401b5101de0c7615771e7b1e05cb93a7dafb) | `LetAnnotationEscapeLambda` (same form) |
| [#2301](https://github.com/elm/compiler/issues/2301) | crash, `a [rank = 2]` | TYPE MISMATCH | [`7c40401b`](https://github.com/pmarreck/elm-compiler/commit/7c40401b5101de0c7615771e7b1e05cb93a7dafb) | `LetAnnotationEscapeArgument` (same form) |
| [#2066](https://github.com/elm/compiler/issues/2066) | crash, `? [rank = 1]` | TYPE MISMATCH | [`f6a27629`](https://github.com/pmarreck/elm-compiler/commit/f6a27629cfd67438a88e81c214a96fbf4e74625c) | `CascadeNumberFloat` (same form) |
| [#2146](https://github.com/elm/compiler/issues/2146) | crash, `? [rank = 1]` | 3 × TYPE MISMATCH | [`f6a27629`](https://github.com/pmarreck/elm-compiler/commit/f6a27629cfd67438a88e81c214a96fbf4e74625c) | `CascadeRecursive` (same pattern) |
| [#2153](https://github.com/elm/compiler/issues/2153) | crash, `? [rank = 1]` | TYPE MISMATCH | [`f6a27629`](https://github.com/pmarreck/elm-compiler/commit/f6a27629cfd67438a88e81c214a96fbf4e74625c) | `CascadeRecursive` (same form) |
| [#2001](https://github.com/elm/compiler/issues/2001) | crash, `a [rank = 2]` | TYPE MISMATCH | [`0a673411`](https://github.com/pmarreck/elm-compiler/commit/0a673411fa1728652e0e38916c4ebc13841629a8) | `LetAnnotationEscapeStructure` (same form) |
| [#2077](https://github.com/elm/compiler/issues/2077) | crash, `a [rank = 2]` | 2 × TYPE MISMATCH | [`0a673411`](https://github.com/pmarreck/elm-compiler/commit/0a673411fa1728652e0e38916c4ebc13841629a8) | `LetAnnotationEscapeExtensible` (same form) |
| [#2100](https://github.com/elm/compiler/issues/2100) | crash, `attributes [rank = 2]` | 3 × TYPE MISMATCH | [`0a673411`](https://github.com/pmarreck/elm-compiler/commit/0a673411fa1728652e0e38916c4ebc13841629a8) | `LetAnnotationEscapeWithMismatch` (same form) |
| [#2185](https://github.com/elm/compiler/issues/2185) | crash, `a [rank = 2]` | TYPE MISMATCH | [`0a673411`](https://github.com/pmarreck/elm-compiler/commit/0a673411fa1728652e0e38916c4ebc13841629a8) | `LetAnnotationEscapePhantom` (same form) |
| [#2176](https://github.com/elm/compiler/issues/2176) | crash, "Used toAnnotation on a type that is not well-formed" | BAD RECORD EXTENSION | [`073493de`](https://github.com/pmarreck/elm-compiler/commit/073493de8e6d1e617f0c0467a7552bf974e21dda) | `RecordExtensionUnit` (same form) |

"Same form" means the regression test in `tests/compile/cases` is the
issue's program reduced and renamed; "same pattern" means it exercises the
same mechanism with different surrounding code.

Two issues on the list this fork was asked to fix are not in the table:

- [#2206](https://github.com/elm/compiler/issues/2206) crashes on 0.19.2
  ("index out of bounds" in the solver's rank pools) but not on `main` at
  `1c278bf5`, which already reports the TYPE MISMATCH. Nothing in this fork
  fixes it; `RecordUpdateRankPools` keeps it from regressing.
- [#1789](https://github.com/elm/compiler/issues/1789) needs elm-ui and a
  file attached to the issue, so it was not reproduced. Its report shows
  `? [rank = 1]`, the signature `f6a27629` fixes, but that is unverified.

## The fixes

- `7c40401b`: an annotation inside a `let` names a type variable that the
  enclosing definition fixes. The unifier now reports the rigid variable
  escaping its scope instead of letting the solver crash later.
  (This commit's message also names #2206; that was wrong, see above.)
- `f6a27629`: after an ordinary type error, the check that an annotation's
  variables were generalized crashed on a variable already marked as an
  error, hiding the real error.
- `0a673411`: the same escape as `7c40401b`, but through the structure of
  an outer variable, which only generalization reveals; it is reported
  against the definition.
- `073493de`: an extensible record alias given a non-record extension is
  reported where it is written.

## Trying it

    nix run github:pmarreck/elm-compiler -- make src/Main.elm

The fork reports Elm 0.19.3 (upstream `main`'s version), so a project's
`elm.json` needs `"elm-version": "0.19.3"`. Its packages are fetched as
usual, into `~/.elm/0.19.3/`.
