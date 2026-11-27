module LetAnnotationEscapeTuple exposing (fanOut)

{-| A tuple annotation inside an unannotated function names `a` for a
component that is the function's argument (elm/compiler #1639).
-}


fanOut model =
    let
        step : ( a, Int )
        step =
            ( model, 3 )
    in
    5
