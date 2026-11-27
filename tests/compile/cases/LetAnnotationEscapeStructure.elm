module LetAnnotationEscapeStructure exposing (f)

{-| The escape happens through structure: `value : Box b` comes from the
unannotated `f`, so `items : List a` is tied to `b`. The unifier sees two
variables of the same rank; only generalization shows that `a` belongs to
`f`. Elm 0.19.2 crashed here (`a [rank = 2]`, elm/compiler #2001).
-}


type Box a
    = Box


unbox : Box a -> List a
unbox Box =
    []


f value =
    let
        items : List a
        items =
            unbox value
    in
    ()
