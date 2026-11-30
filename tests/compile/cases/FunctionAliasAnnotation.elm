module FunctionAliasAnnotation exposing
    ( checkSwapped
    , idInt
    , localCall
    , signal
    , step
    , sumBoth
    , sumViaAlias
    )

{-| A function definition with arguments whose annotation is a parameterized
type alias of a function type. Canonicalize.Pattern.canTypedArgs used to unwrap
the alias body without substituting the alias's type arguments, leaving parameter
indices pointing past or into the wrong slots of the annotation's free-variable
array (segfaulting on monomorphic annotations or binding the wrong type
variables). Substituting via Elm.Interface.dealias also exercises
Elm.Interface.dealias when a record extension argument is itself an extensible
record or an alias of one.
-}


type alias Endomorphism a =
    a -> a


idInt : Endomorphism Int
idInt x =
    x + 1


type alias Watching s p =
    { s
        | x : Float
        , patrol : { p | seed : Float }
        , weaponSequence : Int
    }


type alias Signal s p =
    Watching s p -> Watching s p


signal : Signal { log : List Int } {}
signal s =
    { s
        | log = s.log ++ [ 1 ]
        , weaponSequence = s.weaponSequence + 1
    }


type alias PairFn a b =
    a -> b -> ( a, b )


swapped : PairFn b a
swapped x y =
    ( x, y )


checkSwapped : ( String, Int )
checkSwapped =
    swapped "ok" 1


type alias ExtFn a =
    { a | y : Int } -> Int


sumBoth : ExtFn { a | z : Int }
sumBoth r =
    r.y + r.z


type alias Inner a =
    { a | z : Int }


sumViaAlias : ExtFn (Inner a)
sumViaAlias r =
    r.y + r.z


localCall : Int
localCall =
    let
        inc : Endomorphism Int
        inc n =
            n + 1
    in
    inc 41


type alias Tail a =
    a -> Int


type alias Head a b =
    a -> Tail b


step : Head String Int
step s n =
    String.length s + n
