# PLAN

Completed items move to `docs/PLAN_LOG.md`; background lives in `docs/plan_context/`.

## Nix build and CI

- [x] Give elm alone the old ansi-wl-pprint so the GHC 9.8 dependencies come from the binary cache (done 2026-11-27 17:36 EST)
- [x] Generate registry.dat in this compiler's binary layout; elm2nix's 0.19.1 layout was rejected and the reactor build went to the network (done 2026-11-27 17:39 EST)
- [x] Run ./test green and prove the smoke and generated checks can fail (done 2026-11-27 17:41 EST)
- [x] Evaluate every system with nix flake check --all-systems --no-build; only x86_64-linux is built (done 2026-11-27 17:42 EST)
- [x] Time a cold build against the 30-minute Mechatron budget: about 2 minutes with dependencies from the binary cache (done 2026-11-27 17:42 EST)
- [ ] Commit the Nix build, then the CI swap and docs; push main; provision and confirm Mechatron CI
- [ ] Report the commit, CI result and build time to the orchestrator

## Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)

- [ ] Acknowledge the briefing to quiet_depths with a plan and questions
- [ ] Reduce the let-annotation Type.Solve crash to a single-file SSCCE and fix it
- [ ] Reproduce and fix the related upstream type-solver issues (#2206, #2100, #1639, #2014, #2185, #2301, #2153, #2001, #2066, #2013, #2077, #2146, #2176, #1789)
- [ ] Allow kernel JavaScript only in the fork's own Num package, never in applications or other packages (owner direction 2026-11-27)
- [ ] Level 1: kernel-backed opaque Num package (mantissa and exponent, no NaN or Infinity, deterministic transcendentals)
- [ ] Fuzz Num against an exact rational oracle: boundary values, long operation chains, no throws, canonical results, rounding within half an ulp
- [ ] Prove Num's arithmetic and rounding in Lean 4 against the same specification the fuzzer checks
- [ ] Level 2: type-directed operators and comparisons for Num
- [ ] Measure Num as kernel JavaScript, WASM and bare Float
- [ ] Consider fork fixes for the comparison, == 0, // and A2/F2 code-generation issues the briefing lists

## Owner decisions

- [ ] Decide the fork's version scheme within Elm 0.19 (FORK.md, Requirements)
- [ ] Decide Num's exponent base: binary or decimal
- [ ] Decide how number literals type once Num has operators
- [ ] Stamp rN-abcdef build provenance without changing the version the compiler reports
