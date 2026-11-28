module ShadowingSeveral exposing (f)

{-| One `let` that shadows two top-level values and an argument at once.
Each must be reported, in the same order as before canonicalization
stopped rebuilding the whole environment for every binding group.
-}


x : Int
x =
    1


y : Int
y =
    2


f : Int -> Int
f a =
    let
        y =
            a

        x =
            a

        a =
            3
    in
    x + y
