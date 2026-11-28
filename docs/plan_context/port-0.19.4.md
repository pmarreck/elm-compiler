# Porting the fixes onto 0.19.4

Owner direction, 2026-11-27: cite current Elm instead of 0.19.2, check the
fixes against upstream's 0.19.4 development branch, and make every commit
cited upstream free of this fork's own files.

## What exists

Upstream's 0.19.4 branch ends at 0b0d3f8d, tagged 0.19.4-beta, and has no
release. Each fix below is one commit whose parent is 0b0d3f8d and which
touches only the compiler, so it can be read and applied on its own. They
are merged into `port-0.19.4` (with the ansi-terminal build patch), and that
branch is merged into the local `main`.

| Commit | Fixes | Notes |
|---|---|---|
| 121c4b28 | #2367 | truncated .elmi/.elmo/.dat no longer hangs; decoder only |
| 92dc766f | #2066, #2146, #2153 | error variable skipped by isGeneric |
| 30a57c81 | #1639, #2001, #2013, #2014, #2077, #2100, #2185, #2301 | unifier escape check plus the post-generalization report; also fixes the three above on its own |
| 446c4e73 | #2176 | BAD RECORD EXTENSION; on 0.19.4-beta the issue's own program compiles, but a type error involving the alias crashes the report |
| f4ccbc8a | #2365 | 0.19.4 regression: every recursive function missing from the generated JavaScript |
| d00269d4 | #2368 | a build interrupted between writing a changed module's interface and d.dat makes the next one miss type errors; a marker file makes the next build recompile every local module once (2026-11-28) |
| 75340ed8 | #2370 (filed 2026-11-27) | 0.19.4 regression: unifying two extensible records that each add a field runs until memory runs out; found compiling quiet_depths |

The 0.19.3-based fix commits (7c40401b, f6a27629, 0a673411, 073493de,
0bfe85a2) stay in history; they carry fork files, so they are not the ones
to cite.

## Why 0.19.4-beta is a risky base

Two of the six fixes repair regressions in the beta itself, and both break
real programs: without f4ccbc8a nearly no program runs, and without
75340ed8 quiet_depths does not compile. Upstream renders `List.List` in its
reports where 0.19.3 rendered `List`, and changed the #2206 message. Other
regressions are likely; our checks cover type errors, the smoke program,
damaged caches and quiet_depths.

## Test changes made along the way

- tests/cache/run builds #2367's two-module project, damages every cache
  file, writes real output (with --output=/dev/null the .elmo files are never
  read) and rebuilds before and after a source change. 31 of 56 builds hang
  on 0.19.3 and 0.19.4-beta.
- The smoke program has its own recursive and mutually recursive functions.
- tests/compile bounds each compile to 60 s and a 1 GB heap.
- Compilers of the same version share package artifacts through ELM_HOME;
  checks that compare compilers must use a fresh package cache each.
