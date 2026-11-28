# Elm

[![Mechatron Prime CI](https://img.shields.io/endpoint?url=https%3A%2F%2Fthelio-nixos.tail66c90.ts.net%2Fbadges%2Felm-compiler.json&style=for-the-badge)](https://thelio-nixos.tail66c90.ts.net/mechatron-prime/)

This is a fork of [elm/compiler](https://github.com/elm/compiler). See
[FORK.md](FORK.md) for how it differs, including its Nix build and CI.

## Upstream bugs fixed here

These open elm/compiler issues crash Elm 0.19.2 and elm/compiler `main`
(`1c278bf5`). With this fork, each issue's program gets an ordinary compile
error instead. [docs/upstream-issues.md](docs/upstream-issues.md) has the
method, the results for every issue and its regression test.

| Issues | Fixed by | What went wrong |
|---|---|---|
| [#1639](https://github.com/elm/compiler/issues/1639), [#2013](https://github.com/elm/compiler/issues/2013), [#2014](https://github.com/elm/compiler/issues/2014), [#2301](https://github.com/elm/compiler/issues/2301) | [`7c40401b`](https://github.com/pmarreck/elm-compiler/commit/7c40401b5101de0c7615771e7b1e05cb93a7dafb) | A `let` annotation names a type variable that the enclosing definition fixes |
| [#2066](https://github.com/elm/compiler/issues/2066), [#2146](https://github.com/elm/compiler/issues/2146), [#2153](https://github.com/elm/compiler/issues/2153) | [`f6a27629`](https://github.com/pmarreck/elm-compiler/commit/f6a27629cfd67438a88e81c214a96fbf4e74625c) | An ordinary type error turned into a solver crash that hid it |
| [#2001](https://github.com/elm/compiler/issues/2001), [#2077](https://github.com/elm/compiler/issues/2077), [#2100](https://github.com/elm/compiler/issues/2100), [#2185](https://github.com/elm/compiler/issues/2185) | [`0a673411`](https://github.com/pmarreck/elm-compiler/commit/0a673411fa1728652e0e38916c4ebc13841629a8) | The same annotation problem, reached through the structure of an outer variable |
| [#2176](https://github.com/elm/compiler/issues/2176) | [`073493de`](https://github.com/pmarreck/elm-compiler/commit/073493de8e6d1e617f0c0467a7552bf974e21dda) | An extensible record alias given a non-record extension |

The fork also stops the compiler hanging forever on a truncated file in
`elm-stuff/`, which a killed or crashed build can leave behind
([`0bfe85a2`](https://github.com/pmarreck/elm-compiler/commit/0bfe85a2078fa385cde6f55ac3062d0a962aece5)).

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
