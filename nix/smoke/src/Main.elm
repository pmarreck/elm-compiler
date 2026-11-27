port module Main exposing (main)

{-| A headless program for the Nix smoke test. JavaScript sends a number to
`request`; the program answers on `result` with a summary that exercises custom
types, pattern matching, record updates and folds, which --optimize rewrites.
-}


port request : (Int -> msg) -> Sub msg


port result : String -> Cmd msg


type Shape
    = Circle Int
    | Square Int


type alias Stats =
    { count : Int
    , total : Int
    }


area : Shape -> Int
area shape =
    case shape of
        Circle radius ->
            3 * radius * radius

        Square side ->
            side * side


summarize : Int -> String
summarize side =
    let
        stats : Stats
        stats =
            List.foldl
                (\shape acc -> { acc | count = acc.count + 1, total = acc.total + area shape })
                { count = 0, total = 0 }
                [ Circle 1, Square 2, Square side ]
    in
    String.fromInt stats.count ++ " shapes, area " ++ String.fromInt stats.total


type Msg
    = Request Int


main : Program () () Msg
main =
    Platform.worker
        { init = \_ -> ( (), Cmd.none )
        , update = \(Request side) model -> ( model, result (summarize side) )
        , subscriptions = \_ -> request Request
        }
