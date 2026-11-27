module LetAnnotationEscapeStructurePlural exposing (f)

{-| Two annotation variables tied to the enclosing definition through
structure.
-}


type Pair a b
    = Pair


toList : Pair a b -> List ( a, b )
toList Pair =
    []


f value =
    let
        pairs : List ( a, b )
        pairs =
            toList value
    in
    ()
