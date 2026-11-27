module CascadeRecursive exposing (describe)

{-| An ordinary mismatch inside an annotated, self-recursive helper that an
earlier definition calls: `first : a` is passed where a `String` is
expected. Elm 0.19.2 crashed with `? [rank = 1]` instead of reporting it
(elm/compiler #2153, #2146).
-}


describe : (a -> String) -> List a -> Maybe String
describe toText items =
    case items of
        first :: rest ->
            describeHelp toText (toText first) rest

        [] ->
            Nothing


describeHelp : (a -> String) -> String -> List a -> Maybe String
describeHelp toText text items =
    case items of
        first :: rest ->
            describeHelp toText first rest

        [] ->
            Nothing
