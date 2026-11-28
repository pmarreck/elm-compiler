# Exponential compile time for doubling alias chains

Workload: `type alias A_k e x = { e | f_k : A_(k-1) {} x, g_k : A_(k-1) { h : Int } x }`
and an annotation that uses `A_n {} Int`. Upstream 0.19.3 and 0.19.4-beta
behave the same way.

Measured on main with a profiling build, offline, one core (2026-11-28):

| levels | time | allocation | Gen.elmi |
|---|---|---|---|
| 14 | 0.27 s | 528 MB | 5.5 MB |
| 16 | 1.10 s | 2.02 GB | 22 MB |

Everything quadruples every two levels. About 60% of the time is
`Elm.Interface.eInterface`: the interface stores every alias node with its
expanded body (`TAlias ... args aliased`), and each body holds the next
level's two alias nodes, so a type that is shared in memory is written as a
tree of 2^n nodes. Canonicalization and the solver keep a roughly constant
share (about 6% and 4%), so they grow exponentially too: alias expansion
substitutes the arguments into the body again for every application.

Each level has only two distinct instantiations of the level below, so a
shared representation is linear. A fix needs both:

1. a type table in the `.elmi` format that writes each distinct type once
   and refers to it by index (the fork's build-keyed caches make a format
   change safe), and
2. alias expansion memoized by alias and arguments in the canonicalizer
   and in the solver's conversion of annotations.

Not pursued: no real program is known to build such a chain (it needs an
alias that uses the previous one twice with different arguments, 14 or
more levels deep), and both changes touch every interface. Revisit if a
real program hits it.
