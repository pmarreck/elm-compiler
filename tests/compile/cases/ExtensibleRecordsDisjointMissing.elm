module ExtensibleRecordsDisjointMissing exposing (bad)

{-| After `apply hurtHull`, the record must have both `f` and `hull`, so a
record with only `f` is a type error that names both fields.
-}


apply : ({ t | f : Float } -> { t | f : Float }) -> { t | f : Float } -> { t | f : Float }
apply g r =
    g r


hurtHull : { a | hull : Float } -> { a | hull : Float }
hurtHull s =
    { s | hull = s.hull - 1 }


bad : { f : Float }
bad =
    apply hurtHull { f = 1 }
