module LetAnnotationEscapeWithMismatch exposing (A, make)

{-| An escape and an ordinary mismatch in the same definition: `b` claims
any `attributes` but passes them to the enclosing function's argument, and
returns `()` where its annotation promises a record (elm/compiler #2100).
-}


type A attributes
    = A { b : attributes -> () }


make getAttribute =
    let
        b : attributes -> { value : String }
        b attributes =
            let
                _ =
                    getAttribute attributes
            in
            ()
    in
    A { b = b }
