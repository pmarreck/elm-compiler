module LetAnnotationEscapeRecord exposing (islands)

{-| The shape that crashed the quiet_depths port: a record annotation inside
a recursive helper names type variables for fields whose types the helper's
arguments fix. Elm 0.19.2 crashed here (`b [rank = 2]`).
-}


islands : Float -> List { length : Float, x : Float, y : Float }
islands start =
    let
        place i ( x, y, placed ) =
            if i <= 0 then
                placed

            else
                let
                    island : { length : Float, x : a, y : b }
                    island =
                        { x = x, y = y, length = 950 + x }
                in
                place (i - 1) ( x + 1, y + 2, placed ++ [ island ] )
    in
    place 3 ( start, start, [] )
