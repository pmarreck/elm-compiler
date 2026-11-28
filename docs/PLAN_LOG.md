# PLAN log

Completed PLAN.md items retired by plan-retire, oldest retirement first.

## Retired 2026-11-27

- [x] [Nix build and CI] Give elm alone the old ansi-wl-pprint so the GHC 9.8 dependencies come from the binary cache (done 2026-11-27 17:36 EST)
- [x] [Nix build and CI] Generate registry.dat in this compiler's binary layout; elm2nix's 0.19.1 layout was rejected and the reactor build went to the network (done 2026-11-27 17:39 EST)
- [x] [Nix build and CI] Run ./test green and prove the smoke and generated checks can fail (done 2026-11-27 17:41 EST)
- [x] [Nix build and CI] Evaluate every system with nix flake check --all-systems --no-build; only x86_64-linux is built (done 2026-11-27 17:42 EST)
- [x] [Nix build and CI] Time a cold build against the 30-minute Mechatron budget: about 2 minutes with dependencies from the binary cache (done 2026-11-27 17:42 EST)
- [x] [Nix build and CI] Commit the Nix build, then the CI swap and docs; push main; provision and confirm Mechatron CI: PASS on all targets (done 2026-11-27 17:44 EST; commit 191f6816)
- [x] [Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)] Acknowledge the briefing to quiet_depths with a plan and questions (done 2026-11-27 17:43 EST)
- [x] [Nix build and CI] Report the commit, CI result and build time to the orchestrator (done 2026-11-27 17:44 EST)
- [x] [Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)] Reduce the let-annotation Type.Solve crash to a single-file SSCCE and fix it: rigid variables escaping into an enclosing scope now report TYPE MISMATCH with a hint (done 2026-11-27 18:12 EST)
- [x] [Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)] Reproduce and fix the related upstream type-solver issues: fixed #1639, #2001, #2013, #2014, #2066, #2077, #2100, #2146, #2153, #2185, #2301 (each a tests/compile case); #2206 already fixed upstream (guard case added); #2176 is a different bug (next item); #1789 needs elm-ui and an attachment, not reproducible offline, same `? [rank = 1]` signature as the cascade fix (done 2026-11-27 18:38 EST)
- [x] [Owner decisions] Decide the fork's version scheme within Elm 0.19. Answer: `X.Y.Z0-bugfixes+rN-HHHHHH` for a bugfixes-only branch and `X.Y.Z0-numeric+rN-HHHHHH` for a numeric branch rebased onto it; from 0.19.3 that is 0.19.30 (context: docs/plan_context/versioning.md; done 2026-11-27 18:50 EST)
- [x] [Owner decisions] Decide Num's exponent base. Answer: measure binary, decimal and base-256 exponents, in kernel JavaScript and WASM, reporting precision as well as speed (done 2026-11-27 18:50 EST)
- [x] [Owner decisions] Dedicated Num operators or overloaded standard operators? Answer: dedicated Num operators first (done 2026-11-27 18:50 EST)

## Retired 2026-11-28

- [x] [Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)] Fix the hang when elm-stuff holds a truncated cache file (left by a crashed run): the file decoder now reports end of file as corruption; tests/cache/run damages every cache file and requires a rebuild or CORRUPT CACHE (done 2026-11-27 19:00 EST)
- [x] [Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)] Report an extensible record alias instantiated with a non-record extension (`{ () | data : a }`) instead of crashing in toAnnotation (elm/compiler #2176): BAD RECORD EXTENSION at the argument, followed through other aliases; stricter than upstream only for an unused malformed alias (done 2026-11-27 19:12 EST)
- [x] [Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)] Map each upstream issue to the commit that fixes it by running its reproduction against every commit's build; record it in docs/upstream-issues.md (corrects 7c40401b's mention of #2206) (done 2026-11-27 19:25 EST)
- [x] [Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)] After all reported bugs are fixed: README section listing the fixed upstream issues with links (owner request 2026-11-27) (done 2026-11-27 19:25 EST)
- [x] [Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)] Port every fix onto upstream's 0.19.4 branch (0b0d3f8d, tagged 0.19.4-beta) as one clean commit each, parent 0b0d3f8d, compiler files only, merged via port-0.19.4 into local main; two more fix beta regressions (#2365, extensible-record memory blowup) (context: docs/plan_context/port-0.19.4.md; done 2026-11-27 21:00 EST; local, not pushed)
- [x] [Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)] Benchmark the six 0.19.4 fix commits against 0.19.4-beta and all fixes together, and record them in docs/plan_context/benchmarks.md: no wall-time or growth change; recursive groups add about 2 MB of real work the beta skipped, record extensions 0.28% on package builds (done 2026-11-27 21:30 EST)
- [x] [Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)] Owner decision: should the fork's main follow 0.19.4-beta or stay on the 0.19.3 release? Answer: follow 0.19.4-beta (upstream's latest commit, 0b0d3f8d) and cite it everywhere; ride it for now (owner 2026-11-27 22:47; context: docs/plan_context/port-0.19.4.md; done 2026-11-27 22:47 EST)
- [x] [Requirements from quiet_depths (context: docs/plan_context/quiet-depths-briefing.md)] Keep the fork's compiled code apart from stock Elm's, which shares the 0.19.4 version: elm-stuff/<version>-<key>/ and artifacts-<key>.dat, key from the compiler source's store hash; tests/cache/separate fails on the previous build (owner choice 2026-11-27 22:52; done 2026-11-27 23:02 EST; commit 62402e24)
- [x] [Owner decisions] How should the fork be numbered on 0.19.4? Answer: `<upstream version>+rN-HHHHHH`, now 0.19.4-beta+rN-HHHHHH, on tags, releases and docs; the compiler keeps reporting plain 0.19.4, so elm.json, package ranges, error-message links and tools see stock Elm; supersedes the 0.19.30 scheme (owner 2026-11-27 22:50; context: docs/plan_context/versioning.md; done 2026-11-27 22:52 EST)
