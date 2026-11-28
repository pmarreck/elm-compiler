# PLAN

Completed items move to `docs/PLAN_LOG.md`; background lives in `docs/plan_context/`.

## Nix build and CI


## Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)

- [ ] Benchmark every compiler fix against the previous build (wall time and allocations, 1 and 12 cores, real corpus plus generated size sweep) (owner requirement 2026-11-27; context: docs/plan_context/benchmarks.md)
- [ ] Adopt performance-profile for ./bm and ./big_o with history outside the repo, before the Num work; cap every benchmarked compile's memory (an uncapped 0.19.4-beta run was OOM-killed five times at about 90 GiB on 2026-11-27) and leave quiet_depths out of the corpus while its Elm work is in progress (owner 2026-11-28 00:02)
- [ ] Profile the superlinear growth of one large module (allocation x2.6 from 800 to 1600 generated functions), present in upstream too
- [ ] Owner option: rebuild automatically when i.dat is corrupt instead of stopping with CORRUPT CACHE (upstream's current behavior, kept for now)
- [ ] Investigate exponential compile time for aliases that reference the previous alias twice (upstream too: about 0.6 s at 14 levels, 22 s at 20, over 60 s at 40)
- [x] Map each upstream issue to the commit that fixes it by running its reproduction against every commit's build; record it in docs/upstream-issues.md (corrects 7c40401b's mention of #2206) (done 2026-11-27 19:25 EST)
- [x] After all reported bugs are fixed: README section listing the fixed upstream issues with links (owner request 2026-11-27) (done 2026-11-27 19:25 EST)
- [x] Port every fix onto upstream's 0.19.4 branch (0b0d3f8d, tagged 0.19.4-beta) as one clean commit each, parent 0b0d3f8d, compiler files only, merged via port-0.19.4 into local main; two more fix beta regressions (#2365, extensible-record memory blowup) (context: docs/plan_context/port-0.19.4.md; done 2026-11-27 21:00 EST; local, not pushed)
- [x] Owner decision: should the fork's main follow 0.19.4-beta or stay on the 0.19.3 release? Answer: follow 0.19.4-beta (upstream's latest commit, 0b0d3f8d) and cite it everywhere; ride it for now (owner 2026-11-27 22:47; context: docs/plan_context/port-0.19.4.md; done 2026-11-27 22:47 EST)
- [x] Keep the fork's compiled code apart from stock Elm's, which shares the 0.19.4 version: elm-stuff/<version>-<key>/ and artifacts-<key>.dat, key from the compiler source's store hash; tests/cache/separate fails on the previous build (owner choice 2026-11-27 22:52; done 2026-11-27 23:02 EST; commit 62402e24)
- [x] Benchmark the six 0.19.4 fix commits against 0.19.4-beta and all fixes together, and record them in docs/plan_context/benchmarks.md: no wall-time or growth change; recursive groups add about 2 MB of real work the beta skipped, record extensions 0.28% on package builds (done 2026-11-27 21:30 EST)
- [ ] Optional: limit the record-extension recheck to declarations that apply an alias with arguments, to remove its 0.28% on package builds
- [ ] Rewrite README, FORK.md and docs/upstream-issues.md for the chosen base, citing the clean commits and Elm 0.19.3 and 0.19.4-beta (waits on the owner decision)
- [x] Investigate elm/compiler #2368 (a killed build can leave a newer .elmi than d.dat, so a later build misses type errors). Answer: reproduced deterministically on 0.19.3 and 0.19.4-beta with a named pipe that stops the build right after the new interface is written; fixed by d00269d4 on 0.19.4-beta (a marker file makes the build after an interrupted one recompile every local module once), merged in 0817ae9f with tests/cache/interrupted (done 2026-11-28 00:06 EST)
- [ ] Ask the owner whether to comment on elm/compiler #2368 with d00269d4 (not in the approved list; its report's recipe restores d.dat by hand, which the fix deliberately does not cover)
- [ ] Benchmark d00269d4 against 0.19.4-beta without quiet_depths and record it in docs/plan_context/benchmarks.md
- [x] Shorten tests/cache/run (84 s for 56 builds) without weakening it, for example by running cases in parallel. Answer: cases run in parallel, at most 8 at a time, each build heap-capped (26 s); it exposed a d.dat write race, fixed by c8d44fbf on 0.19.4-beta (merged 5f2595cd); same verdicts in 10 of 10 runs, and the beta still fails the same 31 cases (done 2026-11-28 00:45 EST; commit 9ae66d5b)
- [ ] Ask the owner whether to file an upstream issue for the d.dat write race (present in 0.19.3 and 0.19.4-beta; fixed by c8d44fbf)
- [ ] Benchmark c8d44fbf against 0.19.4-beta without quiet_depths and record it in docs/plan_context/benchmarks.md
- [x] After all reported bugs are fixed: one concise, professional comment per open upstream report linking the fork and its clean fixing commit against 0.19.4-beta, plus a new issue for the extensible-record regression. Answer: posted on #1639, #2001, #2013, #2014, #2066, #2077, #2100, #2146, #2153, #2176, #2185, #2301, #2365 and #2367 and filed #2370, after an independent reviewer reran every claim (it caught #2014's fourth program); each posted text read back identical to its draft; #2206 (fixed in 0.19.3) and #1789 (unreproduced) skipped (done 2026-11-27 23:48 EST)
- [ ] Keep stock Elm semantics by default: a project switching to the fork for bug fixes must not break or change behavior (owner requirement 2026-11-27; context: docs/plan_context/quiet-depths-briefing.md)
- [ ] Incorporate the Policy-Driven Exact Arithmetic spec (v0.1 plus Elm addendum v0.2) as the Num requirements, reconciling it with the items below (owner request 2026-11-27 23:00; context: docs/plan_context/pdea.md)
- [ ] Amend the spec so a policy can make + - * and comparisons total, never Maybe or Result: unlimited budget without a per-operation work cap, or a saturating range from -MAX(64) to +MAX(64) with nonzero results below MIN(64) in magnitude clamped to ±MIN(64) (owner 2026-11-27 23:06 and 23:10; context: docs/plan_context/pdea.md)
- [ ] Make Exact a new built-in numeric type with the spec's aliases and const-like budget arguments, its arithmetic done by WASM compiled from the spec's Rust core (owner 2026-11-27 23:10 and 23:11; context: docs/plan_context/pdea.md)
- [ ] Allow kernel JavaScript only in the fork's own Num package, never in applications or other packages (owner direction 2026-11-27)
- [ ] Level 1: kernel-backed opaque Num package, finite and rational by construction: partial operations return Maybe/Result or take refined arguments, fromFloat returns Maybe (context: docs/plan_context/quiet-depths-briefing.md)
- [ ] Fuzz Num against an exact rational oracle: boundary values, long operation chains, no throws, canonical results, rounding within half an ulp
- [ ] Prove Num's arithmetic and rounding in Lean 4 (writing-lean skill) against the same specification the fuzzer checks; the JavaScript is tied to it by differential testing
- [ ] Level 2: dedicated Num operators and comparisons (owner decision 2026-11-27); overloading the standard operators is a later option
- [ ] Measure Num as kernel JavaScript, WASM and bare Float, for binary, decimal and base-256 exponents (time and precision)
- [ ] Consider fork fixes for the comparison, == 0, // and A2/F2 code-generation issues the briefing lists

## Owner decisions

- [x] How should the fork be numbered on 0.19.4? Answer: `<upstream version>+rN-HHHHHH`, now 0.19.4-beta+rN-HHHHHH, on tags, releases and docs; the compiler keeps reporting plain 0.19.4, so elm.json, package ranges, error-message links and tools see stock Elm; supersedes the 0.19.30 scheme (owner 2026-11-27 22:50; context: docs/plan_context/versioning.md; done 2026-11-27 22:52 EST)
- [ ] Rule on the version label's details: what N counts (all commits or since the fork point) and how the numeric line is labeled (context: docs/plan_context/versioning.md)
- [ ] Decide how number literals type once Num has operators
- [ ] Decide Num's overflow policy: Maybe, saturate, or a growing exponent; the PDEA spec makes it a per-type policy (context: docs/plan_context/quiet-depths-briefing.md, docs/plan_context/pdea.md)
- [ ] Freeze the packed Exact layouts and their MAX and MIN after the pdea project's Exact(64) and Exact(128) experiment; in-range results that do not fit round to the best rational approximation (owner 2026-11-27 23:30; context: docs/plan_context/pdea.md)
- [ ] Confirm the compatibility design: Int and Float never change meaning, Num is opt-in by use, the switch selects Num's backend, stock runtime changes are opt-in (context: docs/plan_context/quiet-depths-briefing.md)
- [ ] Decide where fork configuration lives: an elm.json field or a compiler flag
- [ ] Stamp rN-abcdef build provenance without changing the version the compiler reports
