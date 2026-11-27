module Broken exposing (count)

{-| Must fail to compile: the smoke test requires a TYPE MISMATCH report. -}


count : Int
count =
    "three"
