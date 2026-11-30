# Compiling Elm to WebAssembly

The owner asked on 2026-11-29 how hard it would be to compile Elm to
WebAssembly. This file holds what earlier projects reached and an evaluation
of alm, the one project that has done it at scale. Nothing here changes the
fork's compiler.

## Earlier work

**Brian Carroll's elm_c_wasm and compiler fork (2019 to 2021).** Elm compiled
to C, Emscripten turned the C into WASM, and a hand-written C runtime with its
own garbage collector ran the pure Elm code; the DOM, Browser and Http stayed
in JavaScript. TodoMVC (2020) and elm-spa-example (2021) ran. His Sept 2021
post: "it's not ready for general use". Last commits: compiler fork
2021-08-15, runtime 2021-09-25. Values carry a type tag in their header
because types are erased before code generation, and Int was 32 bits, which
he noted breaks Time.

**alm, by Anders Hovmöller (2026-07-03 to 2026-08-02, github.com/boxed/alm).**
An Elm compiler in Rust with JavaScript, WasmGC and LLVM native backends.
It monomorphizes the whole program, so every function copy has concrete types
(polymorphic recursion is rejected); ships its own implementations of the
core libraries instead of compiling elm/core; runs the Elm Architecture inside
the WASM module and reaches the DOM through imported JavaScript functions.
Int is a 64-bit integer under WasmGC and native but a double under JS, so one
program can give different results on different backends (its benchmark notes
keep values under 2^53 so they agree). The workspace declares
`license = "BSD-3-Clause"` in Cargo.toml since its first commit; there is no
LICENSE file with the text or a copyright line.

## alm evaluated (2026-11-29)

alm 56f9b47 was built and run on a shared 128-thread x86_64 Linux host. The
evaluation harness is kept outside version control for now; it moves into a
fork of alm if there is one.

### Build

A Nix derivation builds alm from its Cargo.lock in the sandbox, with
`--no-default-features` (JavaScript and WasmGC only). The native backend
needs LLVM 16 and a rustup toolchain (`+1.72.1`) that its build script
invokes, so it was not built.

### Tests

Without the native feature, 8 test files (42 tests) do not compile: they call
the native backend directly, and one target that fails to compile stops cargo
from running any. `wasmgc_test.rs` (165 tests) has the same problem in one
helper whose comment says it returns nothing when the native toolchain is
missing "so the JS/WasmGC diff still runs"; a two-line feature gate restores
that, and nothing else was changed.

| run | passed | failed | ignored |
|---|---|---|---|
| sandbox only | 676 | 24 | 1 |
| plus an Elm package cache and git | 696 | 4 | 1 |

All 164 non-ignored WasmGC tests pass once the package cache is present (the
ignored one is a benchmark). The four remaining failures:

- Two `install` tests need elm/http, which the local package cache lacked.
- `mjs_linear_algebra_kernel`: the test helper passes the whole generated
  program to `node -e` as one argument. Linux caps a single argument at
  131072 bytes (checked: 131000 passes, 131100 fails); macOS has no
  per-argument cap. A Linux-only bug in the test harness.
- `make_live_serves_the_program_and_its_bundle` passed in one run and failed
  in the next with a connection reset: flaky. Likely cause, not reproduced:
  the helper frees a port and returns as soon as anything accepts on it, so a
  parallel test's server can answer instead of the one under test.

The author wrote on 2026-08-02 that the WASM target "passes all the same test
suites, which is the total test suite of all packages in the package
manager", but the repository has no package-wide test runner to check that
against.

### Compute benchmarks

alm's own nine workloads, built with alm's JavaScript and WasmGC backends and
with official Elm `--optimize` through alm's port harness: Elm 0.19.1, Elm
0.19.2 and this fork. Each backend and workload ran in a fresh process, three
processes each, timed as alm times them (median of 25 calls after 10
warmups), pinned to 1 core or 12. All backends gave the same result for every
workload. The host was shared with other work (load average 20 to 85), so
small differences are noise; Elm 0.19.1, 0.19.2 and the fork ran at the same
speed throughout.

Speed of alm's WasmGC output relative to official Elm 0.19.1 (above 1 means
WasmGC is faster):

| workload | V8, 12 cores | V8, 1 core | JavaScriptCore, 12 cores | JavaScriptCore, 1 core |
|---|---|---|---|---|
| fib 35 | 1.32 | 1.29 | 0.46 | 0.46 |
| binary-trees | 0.92 | 0.72 | 0.50 | 0.51 |
| list map 1M | 4.53 | 16.52 | 4.84 | 15.39 |
| list filter 1M | 3.92 | 9.61 | 3.44 | 4.31 |
| list fold 1M | 2.56 | 3.19 | 2.03 | 1.83 |
| Dict 100k | 1.21 | 1.14 | 0.99 | 0.96 |
| mandelbrot | 0.98 | 0.99 | 0.45 | 0.46 |
| sort 100k | 1.26 | 1.30 | 0.87 | 0.78 |
| float-list sum 1M | 7.32 | 19.27 | 6.00 | 7.13 |

V8 is node 24.22.2. JavaScriptCore is the `jsc` shell from WebKitGTK 2.54.2:
the engine Safari uses, but not Apple's build, CPU or iOS, so it is evidence
about iPhones, not proof. Its list-map timings varied widely between samples,
so that row's ratio is only good to "several times". JavaScriptCore's
optimizing WebAssembly tier was active (turning it off made fib 33% slower).

What the numbers say:

- WasmGC wins where official Elm allocates heavily, in list building and
  folding, in both engines. In V8 on one core, official Elm's list map,
  filter and float-list sum slow down 2.6 to 3.9 times against 12 cores,
  since V8's garbage collector loses its helper threads, while alm's output
  barely changes.
- On fib, mandelbrot and binary trees, WasmGC is 1.3 times faster, even and
  0.72 to 0.92 times as fast in V8, and about half official Elm's speed on
  all three in JavaScriptCore.
- alm's own JavaScript output is about as fast as official Elm's in V8 on 12
  cores (0.65 to 1.22 times), but 2.6 to 3.7 times faster on list map, filter
  and float-list sum in V8 on one core and 1.6 to 5.9 times faster on them in
  JavaScriptCore: part of the list gain comes from alm's runtime library, not
  from WASM.
- alm's published comparison (bench-report/report.html, Apple Silicon,
  2026-08-01) has official Elm at 102.3 ms and alm's JavaScript at 12.4 ms on
  list map; here they took 46 to 48 ms and 40 to 48 ms, in alm's original
  single-process harness as well as the fresh-process one. That harness does
  make official Elm's float-list sum 3 to 4 times slower than a fresh process
  does (350 to 440 ms against 114 ms), which inflates that ratio.

## What it means for this fork

- A WasmGC backend for Elm is doable, and alm is the reference design.
- The gain is workload- and engine-dependent: large for list-heavy pure code,
  small, none or negative for call-heavy, float and tree code, and similar or
  smaller in JavaScriptCore, which every iPhone browser uses, where call-heavy
  and float code runs at half speed. How much of a quiet_depths
  simulation step is list and record work is still unmeasured.
- alm can legally be forked (BSD-3), but a fork inherits the Int split
  between backends, which conflicts with the rule that stock Elm semantics
  stay the default, and it replaces elm/core with its own libraries.

If alm is forked, the known first work: add the BSD-3 license text (asking
the author to add his copyright line first needs owner approval, as any
third-party contact does), make the tests compile without the native
backend, fix the Linux argument-length bug and the port race in the tests,
run the tests in CI, and move this evaluation harness into the fork.
