module RecordExtensionUnit exposing (addExtension)

{-| An extensible record alias given `()` as its extension describes a
record extending something that is not a record. Elm 0.19.1 accepted the
alias and then crashed with "Used toAnnotation on a type that is not
well-formed" once a function used it (elm/compiler #2176).
-}


type alias Extensible extension data =
    { extension | data : data }


type alias WithoutExtension data =
    Extensible () data


type alias WithSimple data =
    Extensible { simple : Int } data


addExtension : WithoutExtension data -> WithSimple data
addExtension { data } =
    { data = data, simple = 0 }
