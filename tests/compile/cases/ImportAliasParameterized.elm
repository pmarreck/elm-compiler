module ImportAliasParameterized exposing (value)

import ImportAlias.Inner exposing (Pair(..))
import ImportAlias.Outer exposing (Pair)


value : Pair Int String
value =
    Pair 1 "one"
