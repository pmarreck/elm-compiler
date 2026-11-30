# Upstream issues fixed in this fork

Each issue's own program was compiled with three kinds of build:

- Elm 0.19.3, the latest release (tag `0.19.3`, commit `1c278bf5`);
- Elm 0.19.4-beta, upstream's latest commit (tag `0.19.4-beta`, commit
  `0b0d3f8d` on the `0.19.4` branch);
- each fix commit on its own, that is `0.19.4-beta` plus that one commit,
  and this fork's `main`.

Every build got its own package cache with no compiled packages in it, and
every compile a fresh copy of the project, so no build could reuse another's
output. A module header was added to snippets that had none, the
`elm-version` was set to the build's version, and nothing else was changed.
The builds of the upstream commits include one patch, `779ac7e7`, which only
lets the compiler build against ansi-terminal 1.1 (the patch nixpkgs applies
to its Elm); it does not touch type checking or code generation.

## The fix commits

Each is a single commit whose parent is `0b0d3f8d` and which changes only
the compiler's source, so it can be read or applied on its own.

| Commit | Fixes | Change |
|---|---|---|
| [`30a57c81`](https://github.com/pmarreck/elm-compiler/commit/30a57c813a5c44e085aa44ff39ca983a7e982245) | #1639, #2001, #2013, #2014, #2077, #2100, #2185, #2301 (and #2066, #2146, #2153) | An annotation's rigid type variable escaping to an enclosing definition is reported as a TYPE MISMATCH, by the unifier or after generalization, instead of crashing the solver |
| [`92dc766f`](https://github.com/pmarreck/elm-compiler/commit/92dc766fd8c29699be7c403463f20f2dad732201) | #2066, #2146, #2153 | The annotation check after solving skips variables already marked as type errors, so the recorded error is reported |
| [`446c4e73`](https://github.com/pmarreck/elm-compiler/commit/446c4e73d97887f3f88c61c6357af4c3f008554c) | #2176 | An alias argument used as a record extension must be a record or a type variable; anything else is BAD RECORD EXTENSION |
| [`121c4b28`](https://github.com/pmarreck/elm-compiler/commit/121c4b2891cf5f49620e13fa180ce2bfca400abf) | #2367 | The binary file decoder treats end of file as corruption instead of waiting forever for more bytes |
| [`d00269d4`](https://github.com/pmarreck/elm-compiler/commit/d00269d442be3f7a778484d6a621588ce95a93df) | #2368 | A build that finds an earlier one was interrupted (a marker file present from the first compiled module until `d.dat` is written) recompiles every local module once |
| [`c8d44fbf`](https://github.com/pmarreck/elm-compiler/commit/c8d44fbf6012247816a20f8a5500e6d40c8711d5) | not filed | `d.dat` is written before the build starts instead of in a background thread that races with the build's own write of it (a crash, or a `d.dat` without its compiled modules) |
| [`f4ccbc8a`](https://github.com/pmarreck/elm-compiler/commit/f4ccbc8a92aaca8c29bc721746470a9c9daa5538) | #2365 | The first definition of each recursive group is optimized and generated again, as in 0.19.3 |
| [`75340ed8`](https://github.com/pmarreck/elm-compiler/commit/75340ed8c37cceb02a35914ea4a673d50c877b8b) | #2370 | Unifying two extensible records that each add a field gives each extension the other record's fields, as in 0.19.3 |
| [`e7c0d3e0`](https://github.com/pmarreck/elm-compiler/commit/e7c0d3e0979f6ea5c4713f396f11e6f7c3d82d61) | not filed | New in 0.19.4-beta: a definition with arguments annotated with a parameterized function type alias (`idInt : Endomorphism Int`) segfaulted; its argument types now get the alias's arguments substituted, and alias expansion no longer substitutes extension types twice |
| [`f07729d3`](https://github.com/pmarreck/elm-compiler/commit/f07729d31aaa7aa3a5b2c382a41195204d9a0929) | not filed | New in 0.19.4-beta: a type exposed both directly and through an alias that only renames it was reported as ambiguous; names that resolve to the same custom type now merge, and different types stay ambiguous |

`30a57c81` also fixes #2066, #2146 and #2153 by itself; `92dc766f` is the
smaller, direct fix for them. The earlier fixes for 0.19.3 (`7c40401b`,
`f6a27629`, `0a673411`, `073493de`, `0bfe85a2`) remain in this fork's
history, but they also carry this fork's own files, so the commits above are
the ones to read or apply.

## Results

| Issue | Elm 0.19.3 | Elm 0.19.4-beta | Fix commit alone | This fork | Regression test |
|---|---|---|---|---|---|
| [#1639](https://github.com/elm/compiler/issues/1639) | crash, `a [rank = 2]` | crash | TYPE MISMATCH (`30a57c81`) | TYPE MISMATCH | `LetAnnotationEscapeTuple` (same form) |
| [#2001](https://github.com/elm/compiler/issues/2001) | crash | crash | TYPE MISMATCH (`30a57c81`) | TYPE MISMATCH | `LetAnnotationEscapeStructure` (same form) |
| [#2013](https://github.com/elm/compiler/issues/2013) | crash | crash | TYPE MISMATCH (`30a57c81`) | TYPE MISMATCH | `LetAnnotationEscapeLambda` (same pattern) |
| [#2014](https://github.com/elm/compiler/issues/2014) | crash, all four crashing programs: three `h [rank = 2]`, one `h [rank = 3]` | crash (all four) | TYPE MISMATCH (`30a57c81`) | TYPE MISMATCH | `LetAnnotationEscapeLambda` (same form), `LetAnnotationEscapeNested` (the `[rank = 3]` program) |
| [#2077](https://github.com/elm/compiler/issues/2077) | crash | crash | 2 × TYPE MISMATCH (`30a57c81`) | 2 × TYPE MISMATCH | `LetAnnotationEscapeExtensible` (same form) |
| [#2100](https://github.com/elm/compiler/issues/2100) | crash | crash | 3 × TYPE MISMATCH (`30a57c81`) | 3 × TYPE MISMATCH | `LetAnnotationEscapeWithMismatch` (same form) |
| [#2185](https://github.com/elm/compiler/issues/2185) | crash | crash | TYPE MISMATCH (`30a57c81`) | TYPE MISMATCH | `LetAnnotationEscapePhantom` (same form) |
| [#2301](https://github.com/elm/compiler/issues/2301) | crash | crash | TYPE MISMATCH (`30a57c81`) | TYPE MISMATCH | `LetAnnotationEscapeArgument` (same form) |
| [#2066](https://github.com/elm/compiler/issues/2066) | crash, `? [rank = 1]` | crash | TYPE MISMATCH (`92dc766f`) | TYPE MISMATCH | `CascadeNumberFloat` (same form) |
| [#2146](https://github.com/elm/compiler/issues/2146) | crash | crash | 3 × TYPE MISMATCH (`92dc766f`) | 3 × TYPE MISMATCH | `CascadeRecursive` (same pattern) |
| [#2153](https://github.com/elm/compiler/issues/2153) | crash | crash | TYPE MISMATCH (`92dc766f`) | TYPE MISMATCH | `CascadeRecursive` (same form) |
| [#2176](https://github.com/elm/compiler/issues/2176) | crash, "Used toAnnotation on a type that is not well-formed" | compiles; a type error involving the alias crashes, "ran into invalid record extension (Unit)" | BAD RECORD EXTENSION (`446c4e73`) | BAD RECORD EXTENSION | `RecordExtensionUnit` (same form) |
| [#2367](https://github.com/elm/compiler/issues/2367) | truncated `.elmi` or `.elmo`: hangs | hangs | `.elmi`: rebuilds; `.elmo`: CORRUPT CACHE (`121c4b28`) | same | `tests/cache/run` (every cache file, four kinds of damage) |
| [#2368](https://github.com/elm/compiler/issues/2368) | after an interrupted build, the next build succeeds and misses the type error | same | TYPE MISMATCH reported (`d00269d4`) | same | `tests/cache/interrupted` |
| [#2365](https://github.com/elm/compiler/issues/2365) | prints 55 | `ReferenceError: $author$project$Main$count is not defined` | prints 55 (`f4ccbc8a`) | prints 55 | the Nix smoke test's recursive functions |
| [#2370](https://github.com/elm/compiler/issues/2370) | compiles in 0.8 s | heap exhausted (2 GB cap) after 22 s | compiles in 0.8 s (`75340ed8`) | compiles | `ExtensibleRecordsDisjoint`, `ExtensibleRecordsDisjointMissing` |

Crashes print "You ran into a compiler bug" with the solver's
`name [rank = N]` signature (for #2176, the message shown). The regression
tests are in `tests/compile/cases` unless named otherwise. "Same form" means
the test is the issue's program reduced and renamed; "same pattern" means it
exercises the same mechanism with different surrounding code.

#2368's report reproduces the problem by compiling the changed module on its
own and then copying the old `d.dat` back. A killed build cannot do that, and
this fix, which notices the interruption itself, does not cover a `d.dat`
restored by hand. `tests/cache/interrupted` interrupts a real build instead:
a named pipe stands where a module's `.elmo` goes, so the build stops right
after the changed module's new interface is written and before `d.dat`. It
fails the same way on 0.19.3 and 0.19.4-beta (five runs out of five on the
beta) and passes with `d00269d4` (three out of three).

Two issues on the list this fork was asked to fix are not in the table:

- [#2206](https://github.com/elm/compiler/issues/2206) crashed Elm 0.19.2
  ("index out of bounds" in the solver's rank pools), but 0.19.3 and
  0.19.4-beta already report the TYPE MISMATCH. Nothing in this fork fixes
  it; `RecordUpdateRankPools` keeps it from regressing.
- [#1789](https://github.com/elm/compiler/issues/1789) needs elm-ui and a
  file attached to the issue, so it was not reproduced. Its report shows
  `? [rank = 1]`, the signature `92dc766f` fixes, but that is unverified.
