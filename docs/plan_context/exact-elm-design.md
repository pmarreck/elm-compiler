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
