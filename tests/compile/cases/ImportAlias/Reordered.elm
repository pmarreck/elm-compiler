module ImportAlias.Reordered exposing (Pair)

import ImportAlias.Inner


type alias Pair a b =
    ImportAlias.Inner.Pair b a
