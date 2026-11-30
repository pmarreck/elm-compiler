module ImportAliasDifferent exposing (value)

import ImportAlias.Different exposing (Thing)
import ImportAlias.Inner exposing (Thing(..))


value : Thing
value =
    Thing 1
