module RecordExtensionThroughAlias exposing (Broken)

{-| The extension reaches the record through another alias's parameter,
and is given a custom type, which is not a record.
-}


type alias Extensible extension data =
    { extension | data : data }


type alias Through extension =
    Extensible extension Int


type Color
    = Red


type alias Broken =
    Through Color
