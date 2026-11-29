# Exact in Elm, phase A: design for owner review

Phase A is the spec's library step (addendum section 9, step 4): an opaque
`Exact` type with checked functions, its arithmetic in the pdea WASM module,
reached through a small trusted kernel bridge. Existing `Int`, `Float`,
literals and operators do not change. Nothing here is built yet.

## Constraints found in the compiler

- Only packages by the authors `elm` and `elm-explorations` may contain
  kernel JavaScript (`Elm.Package.isKernel`); the crawler, the
  canonicalizer and code generation all check it.
- Packages come from package.elm-lang.org: the solver resolves versions from
  `registry.dat`, and downloads go through the package server, which knows
  nothing about this fork's package. So the Exact package cannot be
  installed like a published package.
- Elm's generated JavaScript initializes synchronously (`Elm.Main.init`
  returns the app at once), while browsers may refuse to compile a WASM
  module synchronously on the main thread above a small size (Chrome once
  enforced a 4 KB limit). Measured on 2026-11-28: headless Chromium 158,
  Firefox 160 and WebKitGTK 2.54.2 (JavaScriptCore, Safari's engine) compile
  and instantiate the 116.5 KB module synchronously on the main thread (see
  Browsers and WebKit below). Safari itself, on Apple hardware, is untested.
- Safari's Lockdown Mode turns WebAssembly off entirely, on iPhones too:
  `WebAssembly` is undefined, and since iOS 17.4 a per-site exception
  reportedly no longer brings it back (WebKit bug 273824). Bitwarden's
  help pages say the same for its web vault. See question 4.

## Proposal

1. **A package built into the compiler.** The compiler carries one package,
   for example `pmarreck/elm-exact` (name to choose), embedded in the binary
   as the reactor's front end already is: its Elm modules, its kernel
   module and the WASM bytes. When a project's `elm.json` depends on it,
   the solver takes its versions from the compiler instead of the registry,
   and the package cache gets its files from the binary instead of a
   download. Projects declare it like any dependency, so using Exact is
   explicit; projects that do not are unaffected.
2. **Kernel code for exactly that package.** `isKernel` admits that one
   package name, not its author, so no application or other package gains
   kernel code (owner direction, 2026-11-27).
3. **The bridge.** `Elm/Kernel/Exact.js` holds the module bytes (base64),
   instantiates them with no imports, checks `pdea_abi_version() == 2`, and
   implements each function by copying 40-byte records into the scratch
   area, calling the export and copying the result back. An `Exact` value is
   its canonical record, so Elm's `==` compares numbers correctly. Statuses
   become `Result` errors. Nothing mathematical is a JS Number.
4. **Bootstrap.** If the module compiles synchronously everywhere at its
   real size, the kernel instantiates it on first use and nothing else
   changes. If not, programs that use Exact need one asynchronous step
   before `init`; the generated code would expose a promise to await, and
   only those programs would change. This is the main open question and
   depends on the module size pdea reports. Current Chromium, Firefox and
   WebKit (Safari's engine, run on Linux) compile the 116.5 KB module
   synchronously, in about 1 to 4 ms (Browsers and WebKit, below), so the
   evidence favors instantiating on first use with no bootstrap step. Apple
   hardware is not yet confirmed. Where WebAssembly is missing, see
   question 4.
5. **API (checked, phase A):** `fromString`, `fromInt`, `fromFraction`,
   `fromFloat`, `toString`, `toFloat`, `add`, `sub`, `mul`, `div`,
   `compare`, `negate`, `abs`, with an `Error` type (`DivisionByZero`,
   `DoesNotFit`, `InvalidInput`, `InputTooLong`). Operators and literals
   wait for phase B and the total policies.

## Tests the design implies

- The package's own tests against the pdea golden vectors (the same
  records native and WASM produce).
- A compile check that kernel code stays forbidden everywhere else: an
  application with a kernel import, and another package with one, must
  still be rejected.
- Generated-code checks that no Exact value passes through a JS Number.
- Stock-behavior checks: programs that do not use Exact compile to the same
  JavaScript as before.

## Questions for the owner

1. Built into the compiler (proposed), or a separately distributed package
   that only this fork's resolver knows about?
2. The package's name.
3. If synchronous compilation is not possible at the module's size, is a
   one-line asynchronous bootstrap acceptable for programs that use Exact?
4. Where WebAssembly is unavailable (Safari's Lockdown Mode, on Macs,
   iPhones and iPads), what should a program that uses Exact do? Options:
   fail at startup with a clear message; start, and have every Exact
   function return an error such as `Unavailable`; or carry a complete
   JavaScript implementation as a fallback, which is a second
   implementation to keep identical, the thing the design avoids by letting
   the module alone decide rounding and errors. Recommendation: fail at
   startup with a clear message, since a game cannot run without its
   numbers and an error mid-game is worse.

## Findings from pdea's ABI version 2 (2026-11-28)

pdea delivered ABI version 2 (its commits 3787fac and 0f95071): exact128-e8
by default, exact128-e12 as a second build, total exports next to the
checked ones, `pdea_profile` describing the build. It fixed exact128-e12's
total underflow in 5af19f1, then added 64-bit arithmetic for small operands
and bounded its rounding in fe70508, where both modules are about 97 KB.
It cut the work per rounding candidate in f246a87 and added checked
powers, roots, rounding to integers and integer division in 516e17f;
e4ce7e5, which has both, is the latest build measured here. Figures are
from c9b15b3 unless they name a later commit. The prototype in `exact-bridge/` is not built or
shipped:

- `exact-bridge.mjs`, the kernel bridge over the module;
- `fast.mjs`, its JavaScript fast path;
- `test.mjs`, 88 checks against BigInt arithmetic, including memory growth
  (`node test.mjs pdea.wasm 8`, `EXACT_FAST_PATH=0` to bypass the fast
  path);
- `mutants.sh`, which breaks the bridge in 18 ways, one at a time, and
  requires each to fail the differential or the conformance test
  (`./mutants.sh e8.wasm e12.wasm`);
- `differential.mjs`, which runs every operation with and without the fast
  path over the same module and requires identical results
  (`node differential.mjs pdea.wasm [pairs] [seed]`);
- `bench.mjs`, checked timings of the bridge and of compiling the module
  (`node bench.mjs pdea.wasm`), and `browser.mjs`, which runs it in a
  headless browser (`node browser.mjs [--bench=ladder.mjs] pdea.wasm chromium|firefox|webkit [EXE]`;
  WebKit's MiniBrowser needs `xvfb-run`);
- `ladder.mjs`, which times each piece of an operation alone and
  cumulatively, with a Float add timed inline as the baseline and the
  whole fast-path add timed inline with every result kept, as a program
  keeps them (`node ladder.mjs pdea.wasm`), and `perf-loop.mjs`, which repeats one
  operation for a profiler;
- `rounding-sim.mjs`, which compares rounding targets on game-like loops
  (`node rounding-sim.mjs exact128-e8.wasm [steps]`).

- **Representation: raw binary** (owner, 2026-11-28 12:00: "we should
  absolutely not store these as strings, but as raw binary values"). A
  value is a plain object of ten signed 32-bit words in the record's
  order: n0 to n3, d0 to d3, the exponent and the sign. Copying it in or out
  of the module is ten word moves, and the fast path reads n and d from two
  words each. Records are canonical, so equal numbers have equal words;
  Elm's generic `==` compares the fields, and the bridge's `equal`
  compares the ten words directly. The strings tried first (40 characters,
  then 20) cost 180 to 350 ns of copying per operation on the module path
  and about 100 ns of decoding and encoding on the fast path.
- **Equality.** `equal` takes 5 ns; Elm's generic `==` takes 89 ns on two
  equal values, since it walks all ten fields, and 17 ns when the first
  word differs (a 20-character string `===` took 9 ns). A built-in Exact
  (phase B) should therefore compile `==` to the kernel's `equal`; an
  opaque phase A type gets the generic one. `test.mjs` checks both on
  pairs that differ in exactly one of the ten words.
- **Fast path.** When both operands' numerators and denominators are safe
  integers (below 2^53) and the exact result fits the profile, the bridge
  computes it in JavaScript and does not call the module. It covers add,
  sub, mul, div and their total forms, compare, fromInt, fromFraction,
  fromFloat (normal doubles) and toFloat; negate and abs never needed the
  module. Everything else goes to the module: text conversion, every error,
  every result that must be rounded or saturated, and wider operands. A
  total operation therefore only takes the fast path when its result is
  exact, which is when it equals the checked result.
- **Identical results by construction and by test.** Arithmetic on safe
  integers is exact whenever the result is itself a safe integer, and
  every intermediate is checked; pdea's canonical record of a value is
  unique, so an exact answer from either path is the same record. The
  differential test found no difference in 448,306 cases on exact128-e8
  (seeds 1 and 3) and 224,665 on exact128-e12 (seed 2) at c9b15b3, and in
  224,202 (e8, seed 4) and 224,798 (e12, seed 5) at fe70508. Nine deliberately
  broken fast paths (no gcd reduction, the exponent range or payload one
  too wide, a comparison bound off by one, no cross-canceling in mul, a
  wrong float exponent bias, no overflow guard in toFloat, decoding 54-bit
  values, no safe check on a sum) each produced differences within 3,000
  pairs. In the test's random mix, which includes wide values and extreme
  exponents on purpose, the fast path answered 48% of adds and subtracts,
  60 to 65% of multiplications and divisions, 84% of comparisons and 98%
  of fromFraction calls. Values such as 0.1, 1.25, 1/3 and small integers
  always take it. After the switch to raw binary the differential found no
  difference in 224,401 (e8, seed 6) and 224,836 (e12, seed 7) cases, and
  twelve broken bridges were each caught: the nine above, a lost sign when
  building a value, two words swapped when copying out of the module, and
  an `equal` that skips a word. The last two are shared by both bridges, so
  `test.mjs` catches them, not the differential, which compares results
  through their BigInt parts so that it does not rely on `equal`. At
  e4ce7e5 it found no difference in 224,192 (e8, seed 8) and 224,453 (e12,
  seed 9) cases.
- **Cost now (node 24, exact128-e8).** An add of 1.25 and 0.5 takes 177 ns
  on the fast path, 439 ns through the module, and 262 ns for the module
  call alone; 0.1 + 0.3 takes 206 ns and 0.1 * 0.3 266 ns on the fast path.
  Of the fast path's 177 ns the arithmetic is about 19 ns: decoding the two
  operand strings costs about 64 ns and building the result string about
  34 ns. An add with a 61-bit numerator takes about 950 ns in the module.
- **Cost at fe70508.** pdea's 64-bit path cut the module call for 1.25 +
  0.5 from 262 ns to 90 ns and the whole trip through the module from
  439 ns to 256 ns; the 61-bit add from about 950 ns to about 420 ns. The
  fast path stays at about 165 to 200 ns, so it is now only somewhat faster
  than the module: both are dominated by the string representation, about
  100 ns of decoding and encoding per operation on the fast path and
  about 170 ns of copying on the module path.
- **Cost with raw binary (fe70508, node 24, exact128-e8).** On the fast
  path an add of 1.25 and 0.5 takes 58 ns, a multiply 53 ns and a
  comparison 43 ns; 0.1 + 0.3 takes 73 ns and 0.1 * 0.3 99 ns. Through the
  module the add takes 184 ns, of which the module call is 91 ns; an add
  with a 61-bit numerator takes about 315 ns.
- **No verdict on cost yet** (owner, 2026-11-28). These are small values.
  Values that have been rounded usually fill the record and miss the fast
  path; see the rounding target below.
- **The module's rounding is still slow, though bounded now.** At c9b15b3
  a total operation whose result must be rounded took about 140 ms on
  exact128-e8 (693 plus a value near 2^-92) and up to 17.6 s on
  exact128-e12: the search tried every exponent. At fe70508 it starts at
  the value's own exponent and stops once a direction is strictly worse;
  in node the six reported inputs take 61 to 85 ms, and 177 ms for one
  against e12's MIN, with the same records as before. At e4ce7e5 the same
  six take 5 to 39 ms (medians 15.3, 15.4, 14.2, 5.4, 31.1 and 39.1 ms),
  again with the same records, and a rounded step of the damping loop
  below takes 42 to 48 ms. That is still more than two frames at 60
  frames per second. The fast path does not help here, since it only
  answers exact results.
- **Conformance.** Both profiles pass all 79 checks with and without the
  fast path, at fe70508 and at e4ce7e5, and all 88 since the memory
  growth checks were added.
- **Bypass switch.** `load(bytes, { fastPath: false })` in the prototype,
  `EXACT_FAST_PATH=0` for the tests. A compiled program has no
  environment, so phase A will read a flag once at startup (assumed: a
  global set before `Elm.init`); the differential test stays the check
  that both settings agree.
- **New checked exports (516e17f).** Reciprocal, integer power, square
  and nth root, floor, ceiling, truncation, and quotient and remainder in
  three conventions (toward zero, Euclidean, and Elm's `modBy`). None
  rounds. Phase A's API does not include them yet; whether it should is
  the owner's call, and the bridge would need tests for them first.
- **Browsers (pdea e4ce7e5, exact128-e8, 2026-11-28).** `bench.mjs` runs
  the same checks and timings in node and, through `browser.mjs`, on the
  main thread of headless Chromium 158 and Firefox 160, cross-origin
  isolated for the finest timers. Neither browser refused to compile or
  instantiate the 116.5 KB module synchronously, and the bridge's
  synchronous `load` worked in both. Each compile gets bytes the engine
  has not seen (a unique custom section), so no cache answers it. A
  synchronous compile took about 1 ms in Chromium (11.6 ms in one run)
  and 3 to 23 ms in Firefox; an asynchronous one about 1 ms and 2.5 ms.
  Medians, as ranges over runs: Chromium four, Firefox three, node one;
  the Float and `equal` rows were kept from two Chromium runs and one
  Firefox run.

  | Operation | node 24 | Chromium 158 | Firefox 160 |
  |---|---|---|---|
  | Float add through the harness (not a baseline; see below) | 6.7 ns | 7.3 to 9.1 ns | 5.3 ns |
  | 1.25 + 0.5, fast path | 57 ns | 42 to 46 ns | 91 to 97 ns |
  | 1.25 + 0.5, through the module | 181 ns | 159 to 167 ns | 214 to 218 ns |
  | 1.25 * 0.5, fast path | 46 ns | 22 to 25 ns | 82 to 97 ns |
  | compare 1.25 0.5, fast path | 39 ns | 34 to 37 ns | 62 ns |
  | 0.1 + 0.3, fast path | 51 ns | 43 to 46 ns | 135 to 176 ns |
  | 0.1 + 0.3, through the module | 186 ns | 164 to 176 ns | 228 to 237 ns |
  | `equal` | 5.2 ns | 4.9 to 5.0 ns | 20 ns |
  | wide + 0.5 (61-bit numerator), module | 313 ns | 290 to 295 ns | 345 to 351 ns |
  | sub A B, total, rounds | 14.6 ms | 13.9 to 14.2 ms | 17.0 to 17.2 ms |

  These figures predate the fix to the module path below. The Float row is
  mostly the harness's own cost per call (a closure call and storing the
  result, 5 to 6 ns), which every row pays, so it is not a baseline: a
  Float add timed inline, as compiled Elm runs it, takes 0.8 ns in
  Chromium, 0.9 ns in node and 1.4 ns in Firefox (`ladder.mjs`). Against
  that, the fast-path add is about 50 times slower in V8 and about 100
  times in Firefox, and the module path 140 to 150 times in V8. Firefox runs the
  JavaScript fast path about twice as slowly as V8, and 0.1 + 0.3 there
  gains little over the module. Timed in pieces, both halves are slower
  in Firefox: the arithmetic on parts (`fast.mjs` alone, 47 to 60 ns
  against 31 to 32 ns in Chromium) and the bridge's wrapping around it
  (about 55 ns against 18 ns). Decoding operands into two reused objects
  instead of new ones saved 5 to 19 ns in Firefox, 4 to 12 ns in node and
  14 ns in one Chromium case, but cost 21 ns in the other (one run each),
  so the bridge keeps allocating; the cause in Firefox is still open for
  the optimization pass. These time
  the bridge called from JavaScript;
  compiled Elm adds its own call overhead, to measure once phase A exists.
- **Where the time goes (2026-11-28 evening, pdea e4ce7e5).** Two methods,
  because neither is enough alone:
  - `ladder.mjs` times each piece of an add alone and then cumulatively.
    Under an optimizing JIT the pieces do not simply add up: V8 removes
    temporary objects that never escape and merges work across pieces, so
    encoding cost 8 to 12 ns alone and nothing once composed. Use its
    whole-operation rungs and its inline Float add as figures; treat the
    differences between rungs as estimates.
  - Linux `perf` on node with V8's JIT symbols (recipe below) samples the
    real composed code and attributes it to JavaScript functions, WASM
    functions, V8's C++ runtime and the garbage collector.
  - **Found and fixed:** the bridge read `x.memory.buffer` on every copy
    in or out (three times per module add) to notice memory growth. In V8
    that getter is a call into C++, and perf put 30% of the module path
    there (the getter, the API callback stub and handle scopes), about
    50 ns per add. The bridge now rebuilds its views only when the cached
    `Int32Array` has become empty, which is what a detached buffer looks
    like after growth (wasm-bindgen checks the same way). New checks grow
    the memory before each copying path and inside a call; three broken
    bridges that skip a rebuild are each caught. The module-path add went
    from 159 to 167 ns to 134 ns in Chromium and from 214 to 218 ns to
    173 ns in Firefox.
  - **After the fix**, perf on node's module-path add: about 69% inside
    pdea's WASM functions, 22% copying records in and out in JavaScript,
    4% garbage collection. The ladder agrees: of a 117 to 134 ns add
    (Chromium, net of the harness), `pdea_add` with the operands already
    in place takes 89 to 98 ns, of which entering WASM is 3 to 4 ns, and
    copying in and out 24 to 29 ns. In Firefox copying costs about 80 ns.
    The largest share is therefore inside pdea: its own reading and
    writing of the 40-byte record plus the arithmetic. Its build strips
    function names (`wasm-opt -O3`), so perf sees wasm-function[2], [3],
    [84], [86] and [87] as the hot ones (export [1] `pdea_add` is a thin
    wrapper) and cannot say which is which; pdea can.
  - **The fast path**, perf on node: 56% in the bridge's add with decode,
    arithmetic and encode inlined into it, 14% in `normalize` (not
    inlined), about 14% garbage collection from the small objects each
    add allocates (the parts objects, the normalized result, the
    10-word record and the `{ ok }` wrapper). Whole fast-path add,
    timed inline: 38 to 41 ns in Chromium, 47 to 48 ns in node, 133 to
    138 ns in Firefox.
  - **Fast path reworked (same evening).** `fast.mjs` now reads the
    record's words directly and writes its answer into one reused object
    (`R`), and the bridge builds the record from it, skipping the
    division for values below 2^32. No parts objects or normalized
    results are allocated any more. Interleaved with the previous version
    (bench.mjs), the add of 1.25 and 0.5 went from 55 to 58 ns to 34 ns in
    node, 42 to 43 ns to 35 ns in Chromium and 95 to 104 ns to 85 ns in
    Firefox; a multiply 22 to 18 ns and a comparison 35 to 29 ns in
    Chromium. Timed inline, the add takes 27 ns in Chromium (about 34
    times a Float add), 37 ns in node and 76 ns in Firefox, but that loop
    let the engine skip building results nothing read; with every result
    kept, as a program keeps them, it is 34 to 35 ns in Chromium (see
    WebKit below). perf on node:
    garbage collection fell from about 15% to 10%; `normalize` is still
    not inlined (20%), and building the 10-word record is now 11 to 21 ns
    of the add (ladder.mjs), which only a smaller representation would
    remove. The conformance test gained small subtraction, division and
    comparison checks (95 in all), and `mutants.sh` breaks the bridge 18
    ways (the twelve above adapted, plus a lost sign flip in subtraction,
    a stale result, a dropped high word and three missed rebuilds after
    memory growth); each is caught. The differential found no difference
    in 224,390 (e8, seed 13) and 224,648 (e12, seed 14) cases.
  - **Tried and rejected:** one function per arithmetic operation instead
    of one factory making all eight, so that V8 keeps separate type
    feedback for each. It was slower: the add went from 35 ns to 48 to
    54 ns in node and from 83 to 90 ns to 102 to 117 ns in Firefox, with
    Chromium unchanged. That is probably
    because each function then also holds the module path's copying,
    which competes with the arithmetic for V8's inlining budget.
  - These runs were on a loaded host (load average 63 to 142 from other
    work); the percentages and the inline Float figures are stable, the
    absolute times are approximate.
- **WebKit, and four engines at b0f7ccad (2026-11-28, 21:25 to 21:35
  EST).** `browser.mjs` now also drives WebKitGTK 2.54.2's MiniBrowser
  (nixpkgs `webkitgtk_6_0`), which runs JavaScriptCore and WebCore,
  Safari's engine. MiniBrowser has no headless mode, so it runs under
  `xvfb-run`, with each run's memory capped:

  ```sh
  systemd-run --user --scope -p MemoryMax=3G -p MemorySwapMax=0 \
    xvfb-run -a node browser.mjs pdea.wasm webkit "$WEBKITGTK/libexec/webkitgtk-6.0/MiniBrowser"
  ```

  It compiled and instantiated both builds (exact128-e8 and e12)
  synchronously on the main thread, cross-origin isolated, and every check
  passed. Chrome and Firefox on iPhones and iPads use the same engine
  (outside some EU versions), so this is the first evidence for iPhones
  too. It is not Apple's build, CPU or iOS policies, so Safari on Apple
  hardware stays unconfirmed. Three interleaved runs per engine for the
  bench rows (host load 7 to 17), two for the ladder rows (load 13 to 16,
  and about 46 for the kept rows); medians, as ranges over runs:

  | Operation | node 24 | Chromium 158 | Firefox 160 | WebKitGTK 2.54.2 |
  |---|---|---|---|---|
  | synchronous compile, the page's first | 0.4 to 0.6 ms | 0.9 to 3.4 ms | 3.4 to 17 ms | 3.3 to 3.9 ms |
  | synchronous instance | 0.1 ms | 0.1 to 0.7 ms | 0.1 to 1.5 ms | 0.1 to 0.2 ms |
  | Float add, inline (ladder) | not run | 0.7 to 0.8 ns | 1.5 to 1.6 ns | 0.7 to 0.8 ns |
  | 1.25 + 0.5, fast path, inline, each result kept (ladder) | not run | 34 to 35 ns | 79 to 80 ns | 47 to 60 ns |
  | 1.25 + 0.5, fast path | 34 ns | 35 to 36 ns | 82 to 85 ns | 57 ns |
  | 1.25 + 0.5, through the module | 128 to 132 ns | 127 to 132 ns | 165 to 168 ns | 161 to 173 ns |
  | `pdea_add` alone, operands in place (ladder) | not run | 92 to 95 ns | 101 ns | 93 to 95 ns |
  | 1.25 * 0.5, fast path | 38 to 39 ns | 17 to 18 ns | 61 to 64 ns | 43 to 44 ns |
  | compare 1.25 0.5, fast path | 33 ns | 29 ns | 50 to 51 ns | 36 to 40 ns |
  | 0.1 + 0.3, fast path | 41 to 63 ns | 37 to 45 ns | 97 to 115 ns | 65 to 67 ns |
  | 0.1 + 0.3, through the module | 135 to 141 ns | 127 to 138 ns | 178 to 179 ns | 185 to 197 ns |
  | `equal` | 5.2 to 5.3 ns | 4.9 ns | 19 to 20 ns | 17 to 18 ns |
  | wide + 0.5 (61-bit numerator), module | 257 to 260 ns | 246 to 252 ns | 292 to 320 ns | 320 to 323 ns |
  | sub A B, total, rounds | 14.3 to 14.7 ms | 13.8 to 13.9 ms | 16.8 to 17.2 ms | 13.6 ms |

  - **Startup.** The page's first synchronous compile took 3.3 to 3.9 ms
    in WebKit. WebKit's first launch of the session (a trial run before
    the series) and Firefox's first run in the series took about 17 ms,
    later runs 3 to 4 ms, which looks like a cold start rather than a cost
    per page. A program pays it once, when the module loads.
  - **Results kept.** A new ladder rung keeps every result where the
    engine cannot see it go unused, as compiled Elm keeps its results (in
    the model, a list). The older inline rung overwrote a local, which let
    the engine skip building them. Keeping them costs 6 to 8 ns in
    Chromium, 2 to 23 ns in Firefox and 12 to 24 ns in JavaScriptCore, so
    the kept figures are the ones a program pays: the fast-path add is
    about 45 times a Float add in Chromium, 50 in Firefox and 60 to 85 in
    WebKit.
  - **Harness.** Rows not marked as ladder rows go through `bench()`,
    which costs about 5 ns per call in V8 and SpiderMonkey but only 1 ns in
    JavaScriptCore, which inlines the harness's closure.
  - **Where WebKit differs.** `pdea_add` itself takes about as long in all
    three browsers (92 to 101 ns on small operands), so pdea's code runs
    equally fast. The JavaScript around it is slower in JavaScriptCore than
    in V8: entering WASM costs 8 to 12 ns against 3 to 4 ns, and the fast
    path's arithmetic about 33 to 41 ns against 16 to 33 ns (ladder
    differences, so estimates). Rounding was slightly the fastest there.
  - Firefox put one ladder run's fast-path add through the harness at
    123 ns and the other at 89 ns; it sometimes settles into a slower mode
    for a whole process, so its single runs vary.
- **Profiling recipe.** perf comes from nixpkgs (`nix build nixpkgs#perf`).
  On this host only user-space events and no call graphs are allowed
  (`perf_event_paranoid` 2), which self time per symbol does not need:

  ```sh
  perf record -k mono -e cycles:u -F 4999 -o fast.data -- \
    node --perf-prof --perf-prof-unwinding-info --interpreted-frames-native-stack \
    perf-loop.mjs pdea.wasm fast 3
  perf inject --jit -i fast.data -o fast.jit.data
  perf report -i fast.jit.data --no-children --sort symbol --stdio
  ```

  `perf-loop.mjs` repeats one operation (`fast`, `module` or `float`).
  V8 writes its JIT dump to the working directory (or `--perf-prof-path`),
  and `perf inject` writes one small file per compiled function next to
  it, thousands per run, so run it in a scratch directory. In browsers, the Firefox Profiler and Chrome's
  performance panel show the same split interactively; naming pdea's
  functions needs a build that keeps the WASM name section.
- **Size.** About 97 KB for either profile at fe70508 (116 KB at
  c9b15b3, 116.5 KB at e4ce7e5 with the new exports; 42,441 bytes with
  `gzip -9`). Question 3 above (an asynchronous step before `init`) is
  less pressing: pdea's note that the module is past what browsers
  compile synchronously on the main thread does not hold for current
  Chromium and Firefox, nor for WebKit, Safari's engine (above). Apple
  hardware remains to check.
## Rounding target (owner question, 2026-11-28 11:56)

The owner asked whether total operations could round to the closest value
whose numerator and denominator both stay within the fast path's limit
(below 2^53), at a small cost in accuracy, so rounded values keep taking
the fast path.

**Where the time goes on a real loop.** Multiplying by 0.98 (49/50, as
damping does) through the bridge at pdea fe70508: steps 1 to 9 take the
fast path, step 10 is exact but too wide for it, and from step 11 nearly
every step must round. Each rounding took about 85 ms in node (about
45 ms at e4ce7e5). The
rounded values fill the record (for example an 86-bit numerator over a
22-bit denominator), as the owner's side agent predicted.

**Simulation** (`rounding-sim.mjs`, 40 steps of damping, and of a velocity
and position integration with dt = 1/60). Targets: "full" is today's
(round only when the 128-bit layout overflows, to the closest value it
holds); "boxW" rounds at the same moments but to the closest value with
numerator and denominator below 2^53; "box" keeps every value below 2^53,
rounding any wider result.

| Loop | Target | Fast path | Exact, wide | Rounded | Error per rounding (mean) | Final error |
|---|---|---|---|---|---|---|
| damping | full | 9 | 3 | 28 | 2^-115.5 | 2^-113 |
| damping | boxW | 10 | 4 | 26 | 2^-105.8 | 2^-106 |
| damping | box | 10 | 0 | 30 | 2^-105.9 | 2^-108 |
| integration | full | 26 | 18 | 76 | 2^-114.8 | 2^-114, 2^-112 |
| integration | boxW | 32 | 25 | 63 | 2^-106.4 | 2^-103, 2^-101 |
| integration | box | 35 | 0 | 85 | 2^-106.1 | 2^-103, 2^-101 |

Float64 ends at about 2^-50.5 on damping and 2^-51 on integration.

**What this shows.**
- Rounding to the 53-bit box costs about 9 bits per rounding: the error
  grows from about 2^-115 to 2^-106. That is still about 2^53 times
  smaller than Float's.
- It barely raises how often the fast path answers. After a rounding,
  the next multiply is usually exact but a few bits wider than 53, so it
  goes to the module (about 0.3 µs), and the step after that rounds again.
- What decides the speed of such loops is the cost of rounding: 85 ms
  in the module at fe70508, about 45 ms at e4ce7e5. A box-bounded closest value is one continued-fraction
  walk over a few exponents. A BigInt version in plain JavaScript takes
  6.4 µs, and a Rust version on 128-bit words should take well under a
  microsecond. Today's full target also reduces to convergents and
  semiconvergents under a size constraint, so it can likely be made about
  as fast. At fe70508 pdea's search spent about 0.4 ms on each of about
  200 candidates.

**Recommendation.** Keep the full target for now and ask pdea to bring
rounding down to microseconds. Adopt the box (boxW, which keeps results
exact whenever they fit) only if full rounding cannot get there, since the
box gives up 9 bits per rounding for little gain in fast-path coverage.
Either target is a policy, so the module and any JavaScript rounding must
implement the same one, checked by the differential test.
