module LetAnnotationEscapePhantom exposing (func)

{-| A phantom type parameter wrapped in another type: `x : Wrapper a`
claims any `a`, but `x` wraps the enclosing function's argument. The
report on elm/compiler #2185 expected this to compile; it cannot, because
the annotation promises more than the definition provides.
-}


type Wrapper a
    = Wrapper (Internal a)


type Internal a
    = Internal


func internal =
    let
        x : Wrapper a
        x =
            Wrapper internal
    in
    True
