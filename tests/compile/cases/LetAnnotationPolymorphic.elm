module LetAnnotationPolymorphic exposing (f, g, h)

{-| Annotated let definitions that are polymorphic, or share a type variable
with the enclosing annotation, must keep compiling.
-}


f : a -> ( a, ( Int, String ) )
f x =
    let
        -- Shares `a` with the enclosing annotation.
        same : a
        same =
            x

        -- Genuinely polymorphic, used at two types.
        twice : b -> ( b, b )
        twice value =
            ( value, value )

        ( n, _ ) =
            twice 1

        ( s, _ ) =
            twice "s"
    in
    ( same, ( n, s ) )


g : List number -> number
g numbers =
    let
        total : number -> List number -> number
        total acc rest =
            case rest of
                [] ->
                    acc

                first :: others ->
                    total (acc + first) others
    in
    total 0 numbers


h x =
    let
        wrap : c -> List c
        wrap value =
            [ value ]

        nested =
            let
                inner : d -> d
                inner value =
                    value
            in
            inner (wrap x)
    in
    nested
