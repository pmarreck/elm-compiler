module CascadeNumberFloat exposing (sum)

{-| A recursive helper whose annotation promises `number` arguments but a
`Float` result, and compares a `number` with a `Float` in a `let`, called
from an earlier definition. Elm 0.19.2 crashed with `? [rank = 1]` instead
of reporting the mismatch (elm/compiler #2066).
-}


sum : List number -> Float
sum items =
    case items of
        [] ->
            0

        _ :: rest ->
            sumHelp 0 0 rest


sumHelp : number -> number -> List Float -> Float
sumHelp total carry items =
    case items of
        [] ->
            total + carry

        first :: rest ->
            let
                correction =
                    if total >= first then
                        0

                    else
                        0
            in
            sumHelp correction 0 rest
