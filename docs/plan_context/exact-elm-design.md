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

pdea delivered ABI version 2 (its commits 3787fac and 0f95071, not yet
pushed): exact128-e8 by default, exact128-e12 as a second build, total
exports next to the checked ones, `pdea_profile` describing the build.
`exact-bridge/exact-bridge.mjs` is a prototype of the kernel bridge, and
`exact-bridge/test.mjs` checks a module through it against BigInt
arithmetic (`node test.mjs pdea.wasm 8`). Neither is built or shipped.

- **Representation.** A value as its canonical 40-byte record held in a
  40-character JS string works: Elm's `==` (`===` underneath) compares
  numbers, as the test's canonical-equality checks show.
- **Cost.** In node 24, `pdea_add` itself takes 278 ns; copying both
  operands in and the result out through a cached memory view brings it to
  about 630 ns, and the prototype's `add` with its result object to about
  0.9 µs. Creating a memory view per call tripled that, so the kernel must
  cache its views and rebuild them only when memory grows.
- **No verdict on cost yet.** These are first numbers from an unoptimized
  prototype and an unoptimized module. Whether Exact is fast enough for a
  given use, such as a per-frame simulation, waits until an optimization
  pass has been done and measured (owner, 2026-11-28). Candidates, none
  tried yet: a kernel fast path for values whose numerator and denominator
  fit in a safe integer, which needs no WASM call at all (the spec's
  small-integer optimization, section 8.3); a denser string form (20
  16-bit characters instead of 40 bytes) to halve copying; and pdea fast
  paths for operands that fit in 64 bits, since its own add of 1.25 and
  0.5 takes 278 ns where its native timings are 90 to 160 ns.
- **Size.** The module is 109 KB for either profile, so question 3 below
  (an asynchronous step before `init`) stays open: pdea says it is past
  what browsers compile synchronously on the main thread, which still
  needs checking against current browsers.
- **Conformance.** exact128-e8 passes all 48 checks. exact128-e12 returns
  status 5 for total results below 2^-2048 instead of ±MIN; reported to
  pdea.
