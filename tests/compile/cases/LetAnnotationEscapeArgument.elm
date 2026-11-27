module LetAnnotationEscapeArgument exposing (f)

{-| `g` claims to accept a function on any `a`, but applies it to `x` from
the enclosing definition (elm/compiler #2301).
-}


f x =
    let
        g : (a -> ()) -> ()
        g h =
            h x
    in
    x
