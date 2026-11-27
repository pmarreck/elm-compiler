module LetAnnotationEscapeLambda exposing (identity2)

{-| The outer value is a lambda's parameter rather than a function's
argument (elm/compiler #2014 and #2013).
-}


identity2 : a -> a
identity2 =
    \t ->
        let
            b : h
            b =
                t
        in
        b
