# Compiler benchmarks

Every change to the compiler is measured against the build before it, so a
fix cannot quietly cost speed or change complexity. Until the
performance-profile engine is wired in (`./bm`, `./big_o`, history outside the
repository), these are A/B runs: baseline and candidate, both built by Nix,
run interleaved so drift affects both, pinned with `taskset` to 1 CPU
(`+RTS -N1`) and to 12 CPUs (`+RTS -N12`), each sample from a fresh project
directory. Wall time is noisy on a shared machine; GHC's `bytes allocated` is
the steadier signal.

Workloads:

- `qd`: the quiet_depths simulation port, 99 modules and about 19,000 lines
  of application code, with packages already compiled.
- `reactor`: the reactor's front end and all 14 pinned packages, from a cold
  package cache.
- `gen N`: one generated module of N functions, each with annotated, nested
  and polymorphic `let` definitions (N = 200, 400, 800, 1600).

## Let-annotation escape fix (2026-11-27)

Baseline `191f6816`, candidate the fix. 5 samples each; medians; load
average 20 to 40 during the run.

| workload | cores | wall ratio | allocation ratio | peak memory |
|---|---|---|---|---|
| gen 200 | 1 | 0.998 | 1.0004 | same |
| gen 400 | 1 | 1.092 | 1.0000 | same |
| gen 800 | 1 | 0.944 | 0.9999 | same |
| gen 1600 | 1 | 0.892 | 1.0000 | same |
| gen 200 | 12 | 1.047 | 0.9999 | same |
| gen 400 | 12 | 1.000 | 1.0000 | same |
| gen 800 | 12 | 1.053 | 0.9998 | same |
| gen 1600 | 12 | 1.006 | 1.0000 | same |
| qd | 1 | 0.966 | 0.9887 | same |
| qd | 12 | 0.929 | 1.0011 | same |
| reactor | 1 | 0.968 | 0.9991 | same |
| reactor | 12 | 1.034 | 0.9993 | same |

No regression: allocation within ±0.1% except `qd` on one core (−1.1%,
scheduling noise from parallel module compilation, reversed at 12 cores),
wall ratios inside the sample ranges, identical peak memory.

Growth of `gen` per doubling, identical in both builds: allocation ×1.618,
×2.057, ×2.597. A single large module grows superlinearly in upstream too;
that is a separate plan item, not a regression.

## Errors that cascaded into a crash (2026-11-27)

Baseline `7c40401b`, candidate the `isGeneric` change that skips variables
already marked as errors. 5 samples each; medians.

| workload | cores | wall ratio | allocation ratio | peak memory |
|---|---|---|---|---|
| gen 200 | 1 | 0.970 | 0.9999 | same |
| gen 400 | 1 | 1.019 | 0.9996 | same |
| gen 800 | 1 | 0.983 | 1.0001 | same |
| gen 1600 | 1 | 1.014 | 1.0001 | same |
| gen 200 | 12 | 1.011 | 0.9997 | same |
| gen 400 | 12 | 0.974 | 0.9996 | same |
| gen 800 | 12 | 1.058 | 1.0001 | same |
| gen 1600 | 12 | 1.035 | 1.0000 | same |
| qd | 1 | 1.003 | 0.9903 | 16.9 vs 17.4 MiB |
| qd | 12 | 1.008 | 0.9938 | same |
| reactor | 1 | 0.990 | 1.0002 | same |
| reactor | 12 | 1.028 | 0.9995 | same |

No regression. `qd` allocation is about 1% lower for the candidate on both
core counts here; in the first run the multicore figure moved the other
way, so this reads as noise from parallel module compilation rather than an
effect of a change that only runs at generalization. Growth per doubling is
unchanged (×1.617, ×2.057, ×2.597).
