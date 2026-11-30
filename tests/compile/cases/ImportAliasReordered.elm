module ImportAliasReordered exposing (value)

import ImportAlias.Inner exposing (Pair(..))
import ImportAlias.Reordered exposing (Pair)


value : Pair Int String
value =
    Pair 1 "one"
