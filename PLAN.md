# PLAN

Completed items move to `docs/PLAN_LOG.md`; background lives in `docs/plan_context/`.

## Nix build and CI


## Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)

- [ ] Benchmark every compiler fix against the previous build (wall time and allocations, 1 and 12 cores, real corpus plus generated size sweep) (owner requirement 2026-11-27; context: docs/plan_context/benchmarks.md)
- [x] Adopt performance-profile for ./bm and ./big_o with history outside the repo, before the Num work; cap every benchmarked compile's memory and leave quiet_depths out of the corpus (owner 2026-11-28 00:02). Answer: ./big_o (allocation growth on generated modules) and ./bm (wall time, generated module and reactor packages, 1 and 12 cores) with a heap-capped adapter and a Nix check of its work oracle; first observations recorded, UNBASELINED (done 2026-11-28 01:05 EST; commit b72d69d8)
- [ ] Owner: review and accept the first baselines on a quiet host (big_o run fa0a6c3b688df2c79442e823b8e57935-gen_allocation; bm runs 2026-11-28 01:03, one case INCONCLUSIVE from load on the pinned CPUs)
- [ ] Run ./big_o and ./bm in CI with the mechatron-prime agent (history storage writable by the runner, quiet CPUs), then add them to ./test
- [ ] Profile the superlinear growth of one large module (allocation x2.6 from 800 to 1600 generated functions), present in upstream too
- [ ] Owner option: rebuild automatically when i.dat is corrupt instead of stopping with CORRUPT CACHE (upstream's current behavior, kept for now)
- [ ] Investigate exponential compile time for aliases that reference the previous alias twice (upstream too: about 0.6 s at 14 levels, 22 s at 20, over 60 s at 40); analysis so far: the expanded type has 2^n nodes but only two distinct instantiations per level, so memoizing alias expansion by alias and arguments should make it linear; doubling chains this deep are rare, so low priority (2026-11-28)
- [ ] Optional: limit the record-extension recheck to declarations that apply an alias with arguments, to remove its 0.28% on package builds
- [x] Rewrite README, FORK.md and docs/upstream-issues.md for the chosen base, citing the clean commits and Elm 0.19.3 and 0.19.4-beta. Answer: done for 0.19.4-beta, with every fix's standalone commit and per-version results (done 2026-11-27 23:15 EST; commits b6d571b0, c0797bc0)
- [x] Investigate elm/compiler #2368 (a killed build can leave a newer .elmi than d.dat, so a later build misses type errors). Answer: reproduced deterministically on 0.19.3 and 0.19.4-beta with a named pipe that stops the build right after the new interface is written; fixed by d00269d4 on 0.19.4-beta (a marker file makes the build after an interrupted one recompile every local module once), merged in 0817ae9f with tests/cache/interrupted (done 2026-11-28 00:06 EST)
- [ ] Ask the owner whether to comment on elm/compiler #2368 with d00269d4 (not in the approved list; its report's recipe restores d.dat by hand, which the fix deliberately does not cover)
- [x] Benchmark d00269d4 against 0.19.4-beta without quiet_depths and record it in docs/plan_context/benchmarks.md. Answer: no regression, allocation within 0.1% (done 2026-11-28 00:10 EST)
- [x] Shorten tests/cache/run (84 s for 56 builds) without weakening it, for example by running cases in parallel. Answer: cases run in parallel, at most 8 at a time, each build heap-capped (26 s); it exposed a d.dat write race, fixed by c8d44fbf on 0.19.4-beta (merged 5f2595cd); same verdicts in 10 of 10 runs, and the beta still fails the same 31 cases (done 2026-11-28 00:45 EST; commit 9ae66d5b)
- [ ] Ask the owner whether to file an upstream issue for the d.dat write race (present in 0.19.3 and 0.19.4-beta; fixed by c8d44fbf)
- [x] Benchmark c8d44fbf against 0.19.4-beta without quiet_depths and record it in docs/plan_context/benchmarks.md. Answer: no regression, allocation within 0.2% (done 2026-11-28 00:52 EST)
- [x] After all reported bugs are fixed: one concise, professional comment per open upstream report linking the fork and its clean fixing commit against 0.19.4-beta, plus a new issue for the extensible-record regression. Answer: posted on #1639, #2001, #2013, #2014, #2066, #2077, #2100, #2146, #2153, #2176, #2185, #2301, #2365 and #2367 and filed #2370, after an independent reviewer reran every claim (it caught #2014's fourth program); each posted text read back identical to its draft; #2206 (fixed in 0.19.3) and #1789 (unreproduced) skipped (done 2026-11-27 23:48 EST)
- [ ] Keep stock Elm semantics by default: a project switching to the fork for bug fixes must not break or change behavior (owner requirement 2026-11-27; context: docs/plan_context/quiet-depths-briefing.md)
- [x] Incorporate the Policy-Driven Exact Arithmetic spec (v0.1 plus Elm addendum v0.2) as the Num requirements. Answer: Num is now Exact; the arithmetic, its fuzzing and proofs, the WASM ABI and the spec amendments belong to the pdea project (~/Code/pdea), and this fork owns the Elm side, as the items below say; the kernel-JS/WASM and exponent-base measurement is superseded by the owner's choice of WASM and a binary exponent (done 2026-11-28 00:55 EST; context: docs/plan_context/pdea.md)
- [ ] Track the pdea project's spec amendment so a policy can make + - * and comparisons total (unlimited budget without a work cap, or saturation to ±MAX and ±MIN with best-rational rounding inside the range), and build the Elm operators on it (owner 2026-11-27 23:06 to 23:30; context: docs/plan_context/pdea.md)
- [ ] Design the Elm side of Exact phase A: where the trusted Exact package lives (built into the compiler or a fork-only package), how the compiler admits its kernel code and links the WASM module, and the bootstrap before Elm.init; owner review before building (owner 2026-11-27 23:10; context: docs/plan_context/exact-elm-design.md, proposal written 2026-11-28 01:00, three questions open)
- [ ] Phase A: opaque Exact type and checked API over the pdea WASM ABI version 2 (fromString, fromInt, fromFraction, fromFloat, toString, toFloat, add, sub, mul, div, compare, negate, abs), finite and rational by construction, partial operations returning Result; existing Int, Float and literals unchanged (context: docs/plan_context/pdea.md, docs/plan_context/quiet-depths-briefing.md)
- [ ] Allow kernel JavaScript only in the fork's own Exact package, never in applications or other packages (owner direction 2026-11-27)
- [ ] Phase B: Exact as a built-in numeric type with const-like budget arguments, context-typed literals and dedicated operators and comparisons (owner decisions 2026-11-27); overloading the standard operators is a later option
- [ ] Measure Exact through the Elm bridge: WASM call overhead and bundle size against bare Float, natively measured costs from pdea as the reference
- [ ] Consider fork fixes for the comparison, == 0, // and A2/F2 code-generation issues the briefing lists; blocked: all but A2/F2 change observable output, so they must be opt-in and wait on the configuration decision below, and direct calls change every program's output, so they need the owner's OK (2026-11-28)

## Owner decisions

- [ ] Rule on the version label's details: what N counts (all commits or since the fork point) and how the numeric line is labeled (context: docs/plan_context/versioning.md)
- [ ] Decide how number literals type once Num has operators
- [x] Decide Num's overflow policy: Maybe, saturate, or a growing exponent. Answer: per the owner's total policy for Exact 128, + - * saturate to ±MAX, nonzero underflow becomes ±MIN, in-range misses round to the best rational approximation; checked variants (Result) remain for code that must detect loss (owner 2026-11-27 23:06 to 23:30, layout frozen 2026-11-28 01:15; context: docs/plan_context/pdea.md; done 2026-11-28 01:15 EST)
- [x] Freeze the packed Exact layouts and their MAX and MIN after the pdea project's Exact(64) and Exact(128) experiment. Answer: exact128-e8 frozen (owner 2026-11-28 01:15, "Freeze it."): 8-bit exponent (-128..127), numerator and denominator sharing a 105-bit payload (L_n + L_d <= 109; balanced about 54 bits each), MAX (2^107-1)*2^127, MIN 2^-128/(2^107-1); Exact(64) stays unfrozen; the total policy (saturate to ±MAX/±MIN, best rational approximation in range) is now requested from pdea (context: docs/plan_context/pdea.md; done 2026-11-28 01:15 EST)
- [ ] Confirm the compatibility design: Int and Float never change meaning, Num is opt-in by use, the switch selects Num's backend, stock runtime changes are opt-in (context: docs/plan_context/quiet-depths-briefing.md)
- [ ] Decide where fork configuration lives: an elm.json field or a compiler flag
- [ ] Stamp rN-abcdef build provenance without changing the version the compiler reports
