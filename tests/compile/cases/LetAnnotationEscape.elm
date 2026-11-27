module LetAnnotationEscape exposing (f)

{-| The annotation says `y` works for any type `a`, but `y` is `x`, whose
type the unannotated `f` fixes. Elm 0.19.2 crashed here (`a [rank = 2]`).
-}


f x =
    let
        y : a
        y =
            x
    in
    y
