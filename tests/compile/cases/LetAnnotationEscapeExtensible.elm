module LetAnnotationEscapeExtensible exposing (test)

{-| The annotation's record extension variable `a` is tied to the type of
the enclosing function's argument (elm/compiler #2077).
-}


test fn value =
    let
        check : { a | foo : Int } -> Bool
        check =
            fn

        record : { foo : Int }
        record =
            value
    in
    check record
