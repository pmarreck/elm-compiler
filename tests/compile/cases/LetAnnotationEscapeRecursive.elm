module LetAnnotationEscapeRecursive exposing (f)

{-| A self-recursive let definition whose annotation is tied to the
enclosing definition through structure. Recursive definitions are
constrained separately, so this checks they are reported too.
-}


type Box a
    = Box


unbox : Box a -> List a
unbox Box =
    []


f value =
    let
        walk : Int -> List a
        walk n =
            if n <= 0 then
                unbox value

            else
                walk (n - 1)
    in
    walk 3
