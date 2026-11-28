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
