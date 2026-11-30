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

## Escapes found at generalization (2026-11-27)

Baseline `f6a27629`. The first candidate gave each recursive annotated
definition's check a header naming the definition, converted eagerly like
any other `let` header. That cost a consistent 0.21–0.34% more allocation
on `gen` (every size, both core counts) and looked about 7% slower at the
smallest one-core sizes: a constant factor, growth unchanged. The header is
only needed to name the definition in an error, so the committed version
skips converting it when the `let` has no body and converts the annotation
only when reporting.

Committed version, 5 samples each; medians:

| workload | cores | wall ratio | allocation ratio | peak memory |
|---|---|---|---|---|
| gen 200 | 1 | 1.005 | 1.0008 | same |
| gen 400 | 1 | 1.037 | 1.0004 | same |
| gen 800 | 1 | 1.000 | 1.0003 | same |
| gen 1600 | 1 | 0.982 | 1.0002 | same |
| gen 200 | 12 | 0.995 | 1.0000 | same |
| gen 400 | 12 | 0.996 | 1.0001 | same |
| gen 800 | 12 | 1.009 | 1.0002 | same |
| gen 1600 | 12 | 1.033 | 1.0002 | same |
| qd | 1 | 0.994 | 1.0043 | 19.7 vs 19.0 MiB |
| qd | 12 | 0.974 | 0.9927 | same |
| reactor | 1 | 0.975 | 1.0004 | same |
| reactor | 12 | 0.980 | 1.0007 | same |

The remaining `gen` cost is at most 0.08% allocation (the header map and
one pass over each definition's rigid variables); wall ratios sit inside
the sample ranges and growth per doubling is unchanged (×1.617, ×2.056,
×2.597). `qd` allocation moved +0.4% on one core and −0.7% on twelve, the
same parallel-compilation noise seen before.

## Truncated cache files (2026-11-27)

Baseline `0a673411`, candidate the file decoder's end-of-file check, which
runs whenever a cached artifact is loaded (`qd` and `gen` load the warm
package cache). 5 samples each; medians:

| workload | cores | wall ratio | allocation ratio | peak memory |
|---|---|---|---|---|
| gen 200 | 1 | 0.960 | 0.9999 | same |
| gen 400 | 1 | 1.040 | 0.9998 | same |
| gen 800 | 1 | 0.983 | 1.0002 | same |
| gen 1600 | 1 | 1.007 | 1.0001 | same |
| gen 200 | 12 | 1.035 | 0.9997 | same |
| gen 400 | 12 | 1.015 | 0.9997 | same |
| gen 800 | 12 | 1.047 | 1.0001 | same |
| gen 1600 | 12 | 0.994 | 1.0001 | same |
| qd | 1 | 1.014 | 0.9925 | 19.2 vs 18.2 MiB |
| qd | 12 | 0.994 | 0.9876 | same |
| reactor | 1 | 0.979 | 1.0003 | same |
| reactor | 12 | 1.064 | 0.9997 | same |

No regression: allocation within 0.03% on `gen` and `reactor`, `qd` within
its usual parallel-compilation noise, wall ratios inside the sample ranges,
growth unchanged (×1.617, ×2.056, ×2.597).

## Record extensions checked at alias applications (2026-11-27)

Baseline `af842eb4`. The check runs at every application of an alias, and
following extensions through other aliases could be exponential for aliases
that reuse each other, so this run adds `alias N`: a chain of N aliases,
each using the previous one twice with a non-record argument, which forces
every extension set. 5 samples each; medians:

| workload | cores | wall ratio | allocation ratio | peak memory |
|---|---|---|---|---|
| alias 10 | 1 | 1.022 | 1.0009 | same |
| alias 12 | 1 | 1.016 | 0.9997 | same |
| alias 14 | 1 | 1.021 | 1.0003 | same |
| alias 16 | 1 | 0.995 | 1.0000 | same |
| alias 10 | 12 | 1.004 | 1.0000 | same |
| alias 12 | 12 | 1.016 | 1.0002 | same |
| alias 14 | 12 | 1.011 | 1.0001 | same |
| alias 16 | 12 | 0.982 | 1.0000 | same |
| gen 200 | 1 | 0.982 | 0.9998 | same |
| gen 400 | 1 | 1.010 | 1.0000 | same |
| gen 800 | 1 | 1.006 | 1.0000 | same |
| gen 1600 | 1 | 1.004 | 1.0000 | same |
| gen 200 | 12 | 1.005 | 0.9994 | same |
| gen 400 | 12 | 0.974 | 0.9999 | same |
| gen 800 | 12 | 0.995 | 1.0003 | same |
| gen 1600 | 12 | 0.994 | 1.0001 | same |
| qd | 1 | 0.967 | 0.9994 | 17.3 vs 20.6 MiB |
| qd | 12 | 0.994 | 0.9928 | same |
| reactor | 1 | 1.008 | 1.0000 | same |
| reactor | 12 | 0.989 | 1.0003 | same |

No regression: allocation within 0.09% everywhere outside `qd`'s usual
noise, wall ratios inside the sample ranges. Growth is identical in both
builds. The alias chain itself grows explosively in upstream too
(allocation ×1.6, ×2.5, ×3.4 per two levels; about 22 s at 20 levels and
over 60 s at 40): a separate plan item.

## The 0.19.4 fix commits (2026-11-27)

Each clean commit against 0.19.4-beta (0b0d3f8d), and all of them (this
fork's main at 904b85e4) against the beta with only 75340ed8. The beta
runs out of memory on quiet_depths, so only the last comparison includes
it; the others use the generated, alias-chain and reactor workloads. Every
compiler got its own package cache. 5 samples each, 1 and 12 cores;
allocation ratios (candidate / base, medians):

| Commit | gen 200 | gen 1600 | alias 10 | alias 16 | reactor | qd |
|---|---|---|---|---|---|---|
| 92dc766f cascade | 1.0011 / 0.9998 | 1.0000 / 0.9999 | 0.9997 / 0.9997 | 0.9999 / 1.0000 | 0.9999 / 0.9996 | |
| 30a57c81 escape | 1.0001 / 1.0009 | 1.0004 / 1.0005 | 1.0006 / 0.9997 | 1.0000 / 1.0000 | 1.0003 / 1.0010 | |
| 446c4e73 record extension | 1.0001 / 1.0000 | 1.0000 / 1.0000 | 1.0015 / 1.0006 | 1.0001 / 1.0001 | 1.0028 / 1.0028 | |
| 121c4b28 truncated cache | 1.0000 / 1.0005 | 1.0000 / 1.0000 | 1.0007 / 0.9995 | 1.0000 / 1.0000 | 0.9999 / 0.9998 | |
| f4ccbc8a recursive groups | 1.0089 / 1.0088 | 1.0010 / 1.0010 | 1.0146 / 1.0129 | 1.0015 / 1.0014 | 1.0109 / 1.0111 | |
| 75340ed8 extensible records | 0.9998 / 1.0001 | 1.0001 / 0.9999 | 0.9986 / 0.9998 | 1.0001 / 1.0000 | 1.0001 / 1.0003 | |
| all fixes | 1.0093 / 1.0088 | 1.0014 / 1.0014 | 1.0165 / 1.0148 | 1.0016 / 1.0016 | 1.0152 / 1.0142 | 1.0149 / 1.0115 |

(1 core / 12 cores.) Wall-time ratios are inside the sample ranges
everywhere, peak memory is unchanged, and the growth ratios between sizes
are the same in every pair.

- The recursive-group fix adds a roughly constant 2 MB: the beta skipped
  optimizing and storing every recursive function, elm/core's included,
  so it did less work by producing wrong output. 0.19.3 does this work.
  The ratio falls with size (1.5% at the smallest, 0.1% at the largest).
- The record-extension fix costs 0.28% on the reactor build, which
  compiles 14 packages from scratch: type declarations are canonicalized a
  second time to check alias applications. Checking only declarations
  that apply an alias with arguments would remove most of it.
- All fixes together are the sum of these.
- 0.19.4 itself is faster than 0.19.3 on the alias chain (alias 16:
  about 1.2 s against 2.4 s), an upstream improvement.

## Interrupted builds (2026-11-28)

d00269d4 (elm/compiler #2368) against 0.19.4-beta (0b0d3f8d), each on its
own package cache, without quiet_depths (see below). 5 samples, 1 and 12
cores. Allocation ratios (candidate / base, medians), 1 core / 12 cores:

| gen 200 | gen 1600 | alias 10 | alias 16 | reactor |
|---|---|---|---|---|
| 1.00032 / 1.00046 | 1.00003 / 1.00000 | 1.00010 / 1.00103 | 1.00004 / 0.99995 | 1.00026 / 1.00001 |

No regression: the fix adds one file check, one small file write and one
removal per build. Every wall-time ratio (0.92 to 1.06) is inside the
overlapping sample ranges, peak memory is unchanged, and the growth ratios
between sizes match to the third digit.

## d.dat written before the build (2026-11-28)

c8d44fbf against 0.19.4-beta, same setup as above. Allocation ratios,
1 core / 12 cores:

| gen 200 | gen 1600 | alias 10 | alias 16 | reactor |
|---|---|---|---|---|
| 1.00061 / 0.99984 | 0.99998 / 0.99996 | 1.00196 / 0.99908 | 1.00008 / 0.99995 | 0.99998 / 0.99971 |

No regression: the only change is that one small write in details
generation now finishes before the build starts. Wall-time ratios (0.91
to 1.07) are inside the overlapping sample ranges, peak memory and
growth are unchanged.

## Function type alias annotations (2026-11-30)

45150c26 against the build before it (bb1c8a18, same compiler source as
ea649f37), through tests/perf/adapter for gen and reactor and the same
compile step for the alias chain of alias-chains.md (offline, `+RTS -M16g`,
a fresh project per sample, warm package artifacts). Two rounds of 3
samples per compiler, alternating, pinned to CPU 100 and to CPUs 100-111.
Ratios are candidate / base medians, 1 core / 12 cores:

| workload | allocation | wall time |
|---|---|---|
| gen 200 | 0.99998 / 1.00001 | 0.938 / 1.057 |
| gen 1600 | 1.00000 / 1.00000 | 1.038 / 1.014 |
| reactor | 0.99999 / 0.99999 | 0.976 / 0.955 |
| alias 10 | 0.99997 / 1.00004 | 0.893 / 0.989 |
| alias 14 | 1.00001 / 1.00000 | 0.960 / 0.999 |

No regression: allocation is unchanged to the fourth decimal, every
wall-time ratio is inside the overlapping sample ranges, and peak memory is
the same or within 0.7% (GHC samples it at major collections). The change
only substitutes alias arguments where they were missed and stops
substituting twice, so none of these workloads does more work.

## Equivalent re-exported aliases (2026-11-30)

5618d89f against the build before it (45150c26's compiler, unchanged
through 74a9cfde), same setup as the previous section. Ratios are candidate
/ base medians, 1 core / 12 cores:

| workload | allocation | wall time |
|---|---|---|
| gen 200 | 0.99999 / 1.00003 | 0.946 / 1.078 |
| gen 1600 | 1.00001 / 1.00001 | 0.957 / 1.038 |
| reactor | 1.00004 / 1.00011 | 0.964 / 0.976 |
| alias 10 | 0.99996 / 0.99992 | 0.984 / 1.008 |
| alias 14 | 0.99999 / 0.99998 | 1.002 / 1.036 |

No regression: allocation within 0.011%, wall-time ratios inside the
overlapping sample ranges, peak memory within 1.3%. The new comparison runs
only when two imports expose a type under the same name.

## Benchmark rules after the out-of-memory kills (2026-11-27)

The first queue of 0.19.4 comparisons ran the stock beta on quiet_depths,
which hits elm/compiler #2370 and allocates without bound. With no memory
cap, the host killed it five times (20:17 to 20:36), each time at about
90 GiB, disturbing everything else on the machine. Since then:

- every benchmarked compile runs with a GHC heap cap (`+RTS -M16g`, far
  above any normal build's peak), so a runaway compiler fails its own run;
- quiet_depths is left out of the corpus while its Elm work is in progress
  (owner, 2026-11-28); the generated, alias-chain and reactor workloads
  remain.

## Correction: every sample above included a registry request (2026-11-28)

Each sample above compiled in a fresh project directory. A new project
makes Elm generate its details, and that calls `Registry.update`, which
POSTs to package.elm-lang.org over TLS (falling back to the cached
registry only when the request fails). So every sample above, in both
builds, carried a network round trip and the TLS work: offline, a
400-function `gen` compile takes 0.155 s of wall time and allocates
244 MB; with the network, 0.44 s and 354 MB. The certificate parsing
alone depends on the host's store (`SSL_CERT_DIR` changed it by 66 MB).

What that means for the results above:

- The no-regression verdicts stand. Both builds paid the same constant,
  so a ratio near 1 is still near 1, but the constant pulled every
  allocation ratio toward 1: a real difference in compile work looks
  roughly half as large on the small `gen` sizes.
- Wall-time ratios were mostly network latency. That is the likely cause
  of the large outliers (11.7 s against 0.4 s of CPU time), which I had
  attributed to load on the pinned CPUs.
- The "growth per doubling" figures include the constant, which makes
  growth look slower than it is. Offline, the doublings from 400 to 1600
  functions cost 2.01x as much more each time after 8af45b1e, and 3.00x
  before it.

From now on, tests/perf/adapter (./bm, ./big_o) and tests/perf/growth run
every compile in a network namespace with no network (`unshare -rn`),
matching the Nix sandbox, and the growth check compares second
differences, so per-process constants cancel. The workload definitions
were bumped to v2 so the earlier observations in the history directory,
which include the round trip, never share a cohort with the new ones.
