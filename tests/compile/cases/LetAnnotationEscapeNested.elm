module LetAnnotationEscapeNested exposing (someValue)

{-| An annotation in a `let` nested inside an unannotated local function
names a variable that the function's argument fixes, two `let` levels
down. Elm 0.19.3 and 0.19.4-beta crashed with `h [rank = 3]`
(elm/compiler #2014, the last program in the report).
-}


someValue : a
someValue =
    let
        anotherIdentity t =
            let
                b : h
                b =
                    t
            in
            b
    in
    anotherIdentity 0
