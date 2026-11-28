{-# LANGUAGE OverloadedStrings #-}
module Canonicalize.Environment
  ( Env(..)
  , Exposed
  , Qualified
  , Info(..)
  , mergeInfo
  , Var(..)
  , Type(..)
  , extensionArgs
  , recordLike
  , Ctor(..)
  , addLocals
  , findType
  , findTypeQual
  , findCtor
  , findCtorQual
  , findBinop
  , Binop(..)
  )
  where


import qualified Data.Map.Merge.Strict as Map
import qualified Data.Map.Strict as Map
import qualified Data.OneOrMore as OneOrMore
import qualified Data.Set as Set

import qualified AST.Canonical as Can
import qualified AST.Prim.Module as Module
import qualified AST.Prim.Name as N
import qualified AST.Prim.Operator as Op
import qualified AST.Prim.TypeName as T
import qualified AST.Prim.TypeVar as T
import qualified Data.Index as Index
import qualified Elm.ModuleName as ModuleName
import qualified Reporting.Annotation as A
import qualified Reporting.Error.Canonicalize as Error
import qualified Reporting.Result as Result



-- RESULT


type Result i w a =
  Result.Result i w Error.Error a



-- ENVIRONMENT


data Env =
  Env
    { _home :: ModuleName.Canonical
    , _vars :: Map.Map N.Name Var
    , _types :: Exposed T.Name Type
    , _ctors :: Exposed N.Name Ctor
    , _binops :: Exposed Op.Name Binop
    , _q_vars :: Qualified N.Name Can.Annotation
    , _q_types :: Qualified T.Name Type
    , _q_ctors :: Qualified N.Name Ctor
    }


type Exposed k a =
  Map.Map k (Info a)


type Qualified k a =
  Map.Map Module.Prefix (Map.Map k (Info a))



-- INFO


data Info a
  = Specific ModuleName.Canonical a
  | Ambiguous ModuleName.Canonical (OneOrMore.OneOrMore ModuleName.Canonical)


mergeInfo :: Info a -> Info a -> Info a
mergeInfo info1 info2 =
  case info1 of
    Specific h1 _ ->
      case info2 of
        Specific h2 _    -> if h1 == h2 then info1 else Ambiguous h1 (OneOrMore.one h2)
        Ambiguous h2 hs2 -> Ambiguous h1 (OneOrMore.more (OneOrMore.one h2) hs2)

    Ambiguous h1 hs1 ->
      case info2 of
        Specific h2 _    -> Ambiguous h1 (OneOrMore.more hs1 (OneOrMore.one h2))
        Ambiguous h2 hs2 -> Ambiguous h1 (OneOrMore.more hs1 (OneOrMore.more (OneOrMore.one h2) hs2))



-- VARIABLES


data Var
  = Local A.Region
  | TopLevel A.Region
  | Foreign ModuleName.Canonical Can.Annotation
  | Foreigns ModuleName.Canonical (OneOrMore.OneOrMore ModuleName.Canonical)



-- TYPES


-- An alias records which of its arguments end up as the extension of a
-- record (see extensionArgs). The set is lazy: it is computed only when an
-- application passes a non-record type and needs checking.
data Type
  = Alias Int ModuleName.Canonical [T.Var] Can.Type (Set.Set T.Var)
  | Union Int ModuleName.Canonical



-- RECORD EXTENSIONS


-- The variables of a type that end up as the extension of a record, such as
-- `ext` in `{ ext | name : String }`, directly or by being passed as the
-- argument of another alias that uses it that way. Applied to an alias's
-- body, these are the alias arguments that must be records. Each nested
-- alias's body is examined once, so chains of aliases stay linear.
extensionArgs :: Can.Type -> Set.Set T.Var
extensionArgs tipe =
  fst (extensionsIn Map.empty tipe)


type ExtensionMemo =
  Map.Map (ModuleName.Canonical, T.Name) (Set.Set T.Var)


extensionsIn :: ExtensionMemo -> Can.Type -> (Set.Set T.Var, ExtensionMemo)
extensionsIn memo tipe =
  case tipe of
    Can.TVar _ ->
      (Set.empty, memo)

    Can.TUnit ->
      (Set.empty, memo)

    Can.TLambda a b ->
      extensionsInAll memo [a, b]

    Can.TType _ _ args ->
      extensionsInAll memo args

    Can.TPair a b ->
      extensionsInAll memo [a, b]

    Can.TTriple a b c ->
      extensionsInAll memo [a, b, c]

    Can.TRecord fields ext ->
      let
        (inFields, memo1) = extensionsInAll memo [ t | Can.FieldType _ t <- Map.elems fields ]
      in
      (maybe inFields (`Set.insert` inFields) ext, memo1)

    Can.TAlias home name args aliasType ->
      let
        (inArgs, memo1) = extensionsInAll memo (map snd args)
      in
      case aliasType of
        Can.Filled real ->
          let (inReal, memo2) = extensionsIn memo1 real in
          (Set.union inArgs inReal, memo2)

        Can.Holey body ->
          let
            (own, memo2) =
              case Map.lookup (home, name) memo1 of
                Just known ->
                  (known, memo1)

                Nothing ->
                  let (found, memo3) = extensionsIn memo1 body in
                  (found, Map.insert (home, name) found memo3)

            passed =
              Set.fromList [ var | (arg, Can.TVar var) <- args, Set.member arg own ]
          in
          (Set.union inArgs passed, memo2)


extensionsInAll :: ExtensionMemo -> [Can.Type] -> (Set.Set T.Var, ExtensionMemo)
extensionsInAll memo types =
  foldl
    (\(found, m) t -> let (more, m1) = extensionsIn m t in (Set.union found more, m1))
    (Set.empty, memo)
    types


-- Whether a type can extend a record: a record, a type variable (checked
-- wherever it is instantiated), or an alias of either.
recordLike :: Can.Type -> Bool
recordLike tipe =
  case tipe of
    Can.TVar _ -> True
    Can.TRecord _ _ -> True
    Can.TAlias _ _ _ (Can.Filled real) -> recordLike real
    Can.TAlias _ _ args (Can.Holey body) -> recordLike (resolveTop (Map.fromList args) body)
    Can.TLambda _ _ -> False
    Can.TType _ _ _ -> False
    Can.TUnit -> False
    Can.TPair _ _ -> False
    Can.TTriple _ _ _ -> False


-- The outermost form of an alias's body given its arguments. recordLike only
-- looks at the top of a type, so arguments are substituted only where they
-- can reach it: a bare variable, or the arguments of another alias.
resolveTop :: Map.Map T.Var Can.Type -> Can.Type -> Can.Type
resolveTop args body =
  case body of
    Can.TVar var -> Map.findWithDefault body var args
    Can.TAlias home name innerArgs inner -> Can.TAlias home name [ (arg, resolveTop args t) | (arg, t) <- innerArgs ] inner
    _ -> body



-- CTORS


data Ctor
  = RecordCtor ModuleName.Canonical [T.Var] Can.Type
  | Ctor
      { _c_home :: ModuleName.Canonical
      , _c_type :: T.Name
      , _c_union :: Can.Union
      , _c_index :: Index.ZeroBased
      , _c_args :: [Can.Type]
      }



-- BINOPS


data Binop =
  Binop
    { _op :: Op.Name
    , _op_home :: ModuleName.Canonical
    , _op_name :: N.Name
    , _op_annotation :: Can.Annotation
    , _op_associativity :: Op.Associativity
    , _op_precedence :: Op.Precedence
    }



-- VARIABLE -- ADD LOCALS


addLocals :: Map.Map N.Name A.Region -> Env -> Result i w Env
addLocals names (Env home vars ts cs bs qvs qts qcs) =
  do  newVars <-
        Map.mergeA
          (Map.mapMissing addLocalLeft)
          (Map.mapMissing (\_ homes -> homes))
          (Map.zipWithAMatched addLocalBoth)
          names
          vars

      Result.ok (Env home newVars ts cs bs qvs qts qcs)


addLocalLeft :: N.Name -> A.Region -> Var
addLocalLeft _ region =
  Local region


addLocalBoth :: N.Name -> A.Region -> Var -> Result i w Var
addLocalBoth name region var =
  case var of
    Foreign  _ _ -> Result.ok (Local region)
    Foreigns _ _ -> Result.ok (Local region)
    Local    r   -> Result.throw (Error.Shadowing name r region)
    TopLevel r   -> Result.throw (Error.Shadowing name r region)



-- FIND TYPE


findType :: A.Region -> Env -> T.Name -> Result i w Type
findType region (Env _ _ ts _ _ _ qts _) name =
  case Map.lookup name ts of
    Just (Specific _ tipe) ->
      Result.ok tipe

    Just (Ambiguous h hs) ->
      Result.throw (Error.AmbiguousType region Nothing name h hs)

    Nothing ->
      Result.throw (Error.NotFoundType region Nothing name (toPossibleNames ts qts))


findTypeQual :: A.Region -> Env -> Module.Prefix -> T.Name -> Result i w Type
findTypeQual region (Env _ _ ts _ _ _ qts _) prefix name =
  case Map.lookup prefix qts of
    Just qualified ->
      case Map.lookup name qualified of
        Just (Specific _ tipe) ->
          Result.ok tipe

        Just (Ambiguous h hs) ->
          Result.throw (Error.AmbiguousType region (Just prefix) name h hs)

        Nothing ->
          Result.throw (Error.NotFoundType region (Just prefix) name (toPossibleNames ts qts))

    Nothing ->
      Result.throw (Error.NotFoundType region (Just prefix) name (toPossibleNames ts qts))



-- FIND CTOR


findCtor :: A.Region -> Env -> N.Name -> Result i w Ctor
findCtor region (Env _ _ _ cs _ _ _ qcs) name =
  case Map.lookup name cs of
    Just (Specific _ ctor) ->
      Result.ok ctor

    Just (Ambiguous h hs) ->
      Result.throw (Error.AmbiguousVariant region Nothing name h hs)

    Nothing ->
      Result.throw (Error.NotFoundVariant region Nothing name (toPossibleNames cs qcs))


findCtorQual :: A.Region -> Env -> Module.Prefix -> N.Name -> Result i w Ctor
findCtorQual region (Env _ _ _ cs _ _ _ qcs) prefix name =
  case Map.lookup prefix qcs of
    Just qualified ->
      case Map.lookup name qualified of
        Just (Specific _ pattern) ->
          Result.ok pattern

        Just (Ambiguous h hs) ->
          Result.throw (Error.AmbiguousVariant region (Just prefix) name h hs)

        Nothing ->
          Result.throw (Error.NotFoundVariant region (Just prefix) name (toPossibleNames cs qcs))

    Nothing ->
      Result.throw (Error.NotFoundVariant region (Just prefix) name (toPossibleNames cs qcs))



-- FIND BINOP


findBinop :: A.Region -> Env -> Op.Name -> Result i w Binop
findBinop region (Env _ _ _ _ binops _ _ _) op =
  case Map.lookup op binops of
    Just (Specific _ binop) ->
      Result.ok binop

    Just (Ambiguous h hs) ->
      Result.throw (Error.AmbiguousBinop region op h hs)

    Nothing ->
      Result.throw (Error.NotFoundBinop region op (Map.keysSet binops))



-- TO POSSIBLE NAMES


toPossibleNames :: Exposed name a -> Qualified name a -> Error.PossibleNames name
toPossibleNames exposed qualified =
  Error.PossibleNames (Map.keysSet exposed) (Map.map Map.keysSet qualified)
