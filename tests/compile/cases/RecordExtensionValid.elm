module RecordExtensionValid exposing (Named, Plain, Through, Wide, addSimple, plain, wide)

{-| An extensible record alias may be given a record, an empty record, a
record alias or a type variable as its extension, directly or through
another alias. All of these must keep compiling.
-}


type alias Extensible extension data =
    { extension | data : data }


type alias Person =
    { name : String }


type alias Plain data =
    Extensible {} data


type alias Wide data =
    Extensible { simple : Int } data


type alias Named data =
    Extensible Person data


type alias Through extension =
    Extensible extension Int


plain : Plain Int
plain =
    { data = 1 }


wide : Wide Int
wide =
    { data = 1, simple = 2 }


addSimple : Plain data -> Wide data
addSimple { data } =
    { data = data, simple = 0 }
