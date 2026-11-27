module RecordUpdateRankPools exposing (problem)

{-| Elm 0.19.1 crashed here with "index out of bounds" in the solver's rank
pools, depending on the name of the second let definition (elm/compiler
#2206). Upstream's current solver already reports the TYPE MISMATCH; this
case keeps it that way.
-}


type alias Item =
    { one : ()
    , two : ()
    }


type Custom a b
    = First a
    | Second b


expectItem : Item -> ()
expectItem =
    always ()


problem item room =
    let
        showOne =
            item.one

        anyNameFromAtoS =
            expectItem { item | two = Second room }
    in
    ()
