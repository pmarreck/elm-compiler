module ExtensibleRecordsDisjoint exposing (both, total)

{-| Unifying two extensible records that each add a field the other lacks.
Elm 0.19.4-beta built each record's extension from the record's own fields
instead of the other's, so unifying the pair again grew the records without
end and the compiler ran out of memory; 0.19.3 compiles this at once.
-}


resolve : ({ t | f : Float } -> { t | f : Float }) -> Int
resolve _ =
    0


hurtHull : { a | hull : Float } -> { a | hull : Float }
hurtHull s =
    { s | hull = s.hull - 1 }


both : Int
both =
    resolve hurtHull


apply : ({ t | f : Float } -> { t | f : Float }) -> { t | f : Float } -> { t | f : Float }
apply g r =
    g r


total : Float
total =
    let
        result =
            apply hurtHull { f = 1, hull = 2 }
    in
    result.f + result.hull
