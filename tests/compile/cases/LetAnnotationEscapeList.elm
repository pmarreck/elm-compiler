module LetAnnotationEscapeList exposing (f)

{-| The escape found through a list entry rather than a definition body:
`pair` claims any `a`, but puts `z` in a list with `x` from outside.
-}


f x =
    let
        pair : a -> List a
        pair z =
            [ z, x ]
    in
    pair x
