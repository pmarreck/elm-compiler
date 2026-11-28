# Elm

[![Mechatron Prime CI](https://img.shields.io/endpoint?url=https%3A%2F%2Fthelio-nixos.tail66c90.ts.net%2Fbadges%2Felm-compiler.json&style=for-the-badge)](https://thelio-nixos.tail66c90.ts.net/mechatron-prime/)

This is a fork of [elm/compiler](https://github.com/elm/compiler). See
[FORK.md](FORK.md) for how it differs, including its Nix build and CI.

## Upstream bugs fixed here

This fork is upstream's 0.19.4 development branch (tag `0.19.4-beta`,
commit `0b0d3f8d`, its latest commit) plus the fixes below. Each fix is
also a standalone commit whose parent is `0b0d3f8d` and which changes only
the compiler's source, so it can be read or applied without anything else
from this fork. [docs/upstream-issues.md](docs/upstream-issues.md) has the
method, the result for every issue on each version and its regression test.

| Issues | Fix (on `0.19.4-beta`) | What went wrong |
|---|---|---|
| [#1639](https://github.com/elm/compiler/issues/1639), [#2001](https://github.com/elm/compiler/issues/2001), [#2013](https://github.com/elm/compiler/issues/2013), [#2014](https://github.com/elm/compiler/issues/2014), [#2077](https://github.com/elm/compiler/issues/2077), [#2100](https://github.com/elm/compiler/issues/2100), [#2185](https://github.com/elm/compiler/issues/2185), [#2301](https://github.com/elm/compiler/issues/2301) | [`30a57c81`](https://github.com/pmarreck/elm-compiler/commit/30a57c813a5c44e085aa44ff39ca983a7e982245) | A `let` annotation names a type variable that the enclosing definition fixes; the solver crashed with `[rank = N]` |
| [#2066](https://github.com/elm/compiler/issues/2066), [#2146](https://github.com/elm/compiler/issues/2146), [#2153](https://github.com/elm/compiler/issues/2153) | [`92dc766f`](https://github.com/pmarreck/elm-compiler/commit/92dc766fd8c29699be7c403463f20f2dad732201) | An ordinary type error turned into a `? [rank = 1]` solver crash that hid it |
| [#2176](https://github.com/elm/compiler/issues/2176) | [`446c4e73`](https://github.com/pmarreck/elm-compiler/commit/446c4e73d97887f3f88c61c6357af4c3f008554c) | An extensible record alias given a non-record extension: 0.19.3 crashes on the issue's program, and 0.19.4-beta crashes reporting a type error that involves the alias; now reported as BAD RECORD EXTENSION |
| [#2368](https://github.com/elm/compiler/issues/2368) | [`d00269d4`](https://github.com/pmarreck/elm-compiler/commit/d00269d442be3f7a778484d6a621588ce95a93df) | A build killed after writing a changed module's interface, but before its record of what it compiled, makes the next build miss type errors in the modules that import it |
| [#2367](https://github.com/elm/compiler/issues/2367) | [`121c4b28`](https://github.com/pmarreck/elm-compiler/commit/121c4b2891cf5f49620e13fa180ce2bfca400abf) | A truncated file in `elm-stuff/`, left by a killed build, hangs every later build |
| [#2365](https://github.com/elm/compiler/issues/2365) | [`f4ccbc8a`](https://github.com/pmarreck/elm-compiler/commit/f4ccbc8a92aaca8c29bc721746470a9c9daa5538) | New in 0.19.4-beta: recursive functions are missing from the generated JavaScript |
| [#2370](https://github.com/elm/compiler/issues/2370) | [`75340ed8`](https://github.com/pmarreck/elm-compiler/commit/75340ed8c37cceb02a35914ea4a673d50c877b8b) | New in 0.19.4-beta: unifying two extensible records that each add a field exhausts memory |

The first five rows fail on both Elm 0.19.3 and 0.19.4-beta: they crash,
hang or miss a type error. The last two are regressions in 0.19.4-beta that
0.19.3 does not have. With the fixes, a crash becomes an ordinary compile
error, a hang becomes a rebuild or a CORRUPT CACHE report, the type error is
reported, and the regressions behave as in 0.19.3.

To try it with [Nix](https://nixos.org/):

    nix run github:pmarreck/elm-compiler -- make src/Main.elm

The compiler reports version 0.19.4, as the beta does, so a project's
`elm.json` needs `"elm-version": "0.19.4"` and nothing else changes. Its
compiled code goes in `elm-stuff/0.19.4-<key>/` rather than
`elm-stuff/0.19.4/`, so it never reuses what stock Elm compiled; see
[FORK.md](FORK.md).

A delightful language for reliable webapps.

Check out the [Home Page](https://elm-lang.org/), [Try Online](https://elm-lang.org/try), or [The Official Guide](https://guide.elm-lang.org/)


<br>

## Install

✨ [Install](https://guide.elm-lang.org/install/elm.html) ✨

For multiple versions, previous versions, and uninstallation, see the instructions [here](https://github.com/elm/compiler/blob/main/installers/README.md).

<br>

## Help

If you are stuck, ask around on [the Elm slack channel][slack]. Folks are friendly and happy to help with questions!

[slack]: https://elm-lang.org/community/slack
