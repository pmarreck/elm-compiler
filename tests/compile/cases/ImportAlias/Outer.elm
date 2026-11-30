module ImportAlias.Outer exposing (Pair, Rule, Thing)

import ImportAlias.Inner


type alias Thing =
    ImportAlias.Inner.Thing


type alias Pair a b =
    ImportAlias.Inner.Pair a b


type alias Rule =
    Int
