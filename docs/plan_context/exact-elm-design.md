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
  module synchronously on the main thread above a small size (Chrome has
  enforced a 4 KB limit; to verify against current browsers).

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
   depends on the module size pdea reports.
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

## Findings from pdea's ABI version 2 (2026-11-28)

pdea delivered ABI version 2 (its commits 3787fac and 0f95071): exact128-e8
by default, exact128-e12 as a second build, total exports next to the
checked ones, `pdea_profile` describing the build. It fixed exact128-e12's
total underflow in 5af19f1, then added 64-bit arithmetic for small operands
and bounded its rounding in fe70508, where both modules are about 97 KB.
Figures are from c9b15b3 unless they say fe70508. The prototype in `exact-bridge/` is not built or
shipped:

- `exact-bridge.mjs`, the kernel bridge over the module;
- `fast.mjs`, its JavaScript fast path;
- `test.mjs`, 48 checks against BigInt arithmetic
  (`node test.mjs pdea.wasm 8`, `EXACT_FAST_PATH=0` to bypass the fast
  path);
- `differential.mjs`, which runs every operation with and without the fast
  path over the same module and requires identical results
  (`node differential.mjs pdea.wasm [pairs] [seed]`).

- **Representation.** A value is its canonical 40-byte record held in a
  20-character JS string, one UTF-16 code unit per 16-bit word, so Elm's
  `==` (`===` underneath) compares numbers. The 40-character form (one
  byte per character) cost about 350 ns of copying per add on top of the
  module's own 262 ns; 20 characters cost about 180 ns (c9b15b3; about
  170 ns at fe70508).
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
  always take it.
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
- **No verdict on cost yet** (owner, 2026-11-28). Remaining candidates:
  a representation that needs no decoding, such as an object of numbers
  (BigInt only for wide parts), whose fields Elm's `==` compares
  structurally, which would bring small operations near the 19 ns of the
  arithmetic but make equality slower (a design choice for the owner).
  pdea's 64-bit fast paths are done (fe70508).
- **The module's rounding is still slow, though bounded now.** At c9b15b3
  a total operation whose result must be rounded took about 140 ms on
  exact128-e8 (693 plus a value near 2^-92) and up to 17.6 s on
  exact128-e12: the search tried every exponent. At fe70508 it starts at
  the value's own exponent and stops once a direction is strictly worse;
  in node the six reported inputs take 61 to 85 ms, and 177 ms for one
  against e12's MIN, with the same records as before. That is still
  several frames at 60 frames per second. The fast path does not help
  here, since it only answers exact results.
- **Bypass switch.** `load(bytes, { fastPath: false })` in the prototype,
  `EXACT_FAST_PATH=0` for the tests. A compiled program has no
  environment, so phase A will read a flag once at startup (assumed: a
  global set before `Elm.init`); the differential test stays the check
  that both settings agree.
- **Size.** About 97 KB for either profile at fe70508 (116 KB at
  c9b15b3), so question 3 above (an
  asynchronous step before `init`) stays open: pdea says it is past what
  browsers compile synchronously on the main thread, which still needs
  checking against current browsers.
- **Conformance.** Both profiles pass all 48 checks with and without the
  fast path.
