module FunctionAliasAnnotationMismatch exposing (bad)

{-| A type mismatch inside a function annotated with a parameterized function
alias must be reported as TYPE MISMATCH rather than segfaulting or binding an
unrelated type variable.
-}


type alias Endomorphism a =
    a -> a


bad : Endomorphism Int
bad x =
    String.fromInt x
