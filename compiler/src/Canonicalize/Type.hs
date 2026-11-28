{-# LANGUAGE Rank2Types #-}
module Canonicalize.Type
  ( canonicalize
  )
  where


import qualified Data.Dups as Dups
import qualified Data.Index as Index
import qualified Data.List as List
import qualified Data.Map as Map
import qualified Data.OneOrMore as OOM
import qualified Data.Set as Set

import qualified Array as A

import qualified AST.Canonical as Can
import qualified AST.Source as Src
import qualified AST.Prim.Fields as F
import qualified AST.Prim.Name as N
import qualified AST.Prim.TypeIndex as T
import qualified AST.Prim.TypeName as T
import qualified AST.Prim.TypeVar as T
import qualified Canonicalize.Environment as Env
import qualified Elm.Interface as I
import qualified Elm.ModuleName as ModuleName
import qualified Reporting.Annotation as A
import qualified Reporting.Error.Canonicalize as E



-- CANONICALIZE ANNOTATION


canonicalize :: Env.Env -> Src.Type -> (Can.Annotation -> a) -> (OOM.OneOrMore E.Problem -> a) -> a
canonicalize env srcType ok err =
  case canType env srcType of
    Result k ->
      k T.empty ok' err
  where
    ok' vars tipe =
      ok $ Can.Forall (T.toArray vars) tipe



-- CANONICALIZE TYPES


canType :: Env.Env -> Src.Type -> Result Can.Type
canType env =
    go
  where
    go (A.At region tipe) =
      A.At region <$>
      case tipe of
        Src.TVar x             -> canVar x
        Src.TType     r   n xs -> Env.withType     env r   n (canUnion env region r n xs) (canAlias env region r n xs) throw
        Src.TTypeQual r h n xs -> Env.withTypeQual env r h n (canUnion env region r n xs) (canAlias env region r n xs) throw
        Src.TLambda x y ys     -> Can.TLambda <$> go x <*> go y <*> traverse go ys
        Src.TUnit              -> return Can.TUnit
        Src.TTuple a b cs      -> goTuple region a b cs
        Src.TEmpty             -> return Can.TEmpty
        Src.TRecord f fs       -> Can.TRecord <$> canFields env f fs
        Src.TExtRec f fs e     -> Can.TExtRec <$> canFields env f fs <*> canExt e

    goTuple r a b cs =
      case cs of
        []  -> Can.TPair   <$> go a <*> go b
        [c] -> Can.TTriple <$> go a <*> go b <*> go c
        _   -> throw $ E.TupleLargerThanThree r



-- CANONICALIZE VAR


canVar :: T.Var -> Result Can.Type_
canVar var =
  Result $ \vars ok _ ->
    case T.register var vars of
      (i,vs) ->
        ok vs (Can.TVar i)



-- CANONICALIZE UNION


canUnion :: Env.Env -> A.Region -> A.Region -> T.Name -> [Src.Type] -> ModuleName.Canonical -> Env.UnionInfo -> Result Can.Type_
canUnion env region nameRegion name srcArgs home (Env.UnionInfo mask (Env.Arity expectedArity)) =
  do  args <- A.fromList <$> traverse (canType env) srcArgs
      let actualArity = A.size args
      if expectedArity == actualArity
        then return $ Can.TType nameRegion home name mask args
        else throw $ E.BadArity_Type region name expectedArity actualArity



-- CANONICALIZE ALIAS


canAlias :: Env.Env -> A.Region -> A.Region -> T.Name -> [Src.Type] -> ModuleName.Canonical -> Env.AliasInfo -> Result Can.Type_
canAlias env region nameRegion name srcArgs home (Env.AliasInfo mask (Env.Arity expectedArity) aliasedType) =
  do  args <- A.fromList <$> traverse (canType env) srcArgs
      let actualArity = A.size args
      if expectedArity == actualArity
        then
          do  checkExtensions name aliasedType args
              return $ Can.TAlias nameRegion home name mask args aliasedType
        else throw $ E.BadArity_Type region name expectedArity actualArity



-- CHECK RECORD EXTENSIONS
--
-- An alias such as `type alias Named a = { a | name : String }` extends a
-- record with an argument, so that argument must be a record, a type variable
-- or an alias of either. Anything else, as in `Named ()`, is not a type, and
-- later passes crash on it. The extension arguments are only worked out when
-- an argument is not a record, which is rare.


checkExtensions :: T.Name -> I.Aliased -> A.Array Can.Type -> Result ()
checkExtensions name aliased args =
  case List.filter (\(_, _, arg) -> not (recordLike arg)) positioned of
    [] ->
      return ()

    candidates ->
      let
        extensions = extensionArgs aliased
      in
      case [ (index, region) | (i, index, A.At region _) <- candidates, Set.member i extensions ] of
        [] -> return ()
        (index, region) : _ -> throw $ E.RecordExtensionNotRecord region name index
  where
    argList = A.toList args
    positioned = List.zip3 (A.toList (T.imap id args)) (Index.indexedMap const argList) argList


-- Whether a type can extend a record: a record, a type variable, or an alias
-- of either. Only the outermost constructor is examined.
recordLike :: Can.Type -> Bool
recordLike (A.At _ tipe) =
  case tipe of
    Can.TLambda _ _ _              -> False
    Can.TVar _                     -> True
    Can.TType _ _ _ _ _            -> False
    Can.TAlias _ _ _ _ xs aliased  -> aliasRecordLike (\i -> recordLike (T.get i xs)) aliased
    Can.TEmpty                     -> True
    Can.TUnit                      -> False
    Can.TPair _ _                  -> False
    Can.TTriple _ _ _              -> False
    Can.TRecord _                  -> True
    Can.TExtRec _ _                -> True


aliasRecordLike :: (T.Index -> Bool) -> I.Aliased -> Bool
aliasRecordLike argRecordLike (I.Aliased body) =
  case body of
    I.TLambda _ _ _              -> False
    I.TVar i                     -> argRecordLike i
    I.TType _ _ _ _              -> False
    I.TAlias _ _ _ xs aliased    -> aliasRecordLike (\i -> aliasRecordLike argRecordLike (I.Aliased (T.get i xs))) aliased
    I.TUnit                      -> False
    I.TPair _ _                  -> False
    I.TTriple _ _ _              -> False
    I.TEmpty                     -> True
    I.TRecord _                  -> True
    I.TExtRec _ _                -> True


-- The arguments of an alias that its body uses as record extensions, directly
-- or by passing them on as such an argument of another alias. Each alias is
-- examined once, so chains of aliases that reuse each other stay linear.
extensionArgs :: I.Aliased -> Set.Set T.Index
extensionArgs (I.Aliased body) =
  fst (extensionsIn Map.empty body)


type Memo =
  Map.Map (ModuleName.Canonical, T.Name) (Set.Set T.Index)


extensionsIn :: Memo -> I.Type -> (Set.Set T.Index, Memo)
extensionsIn memo tipe =
  case tipe of
    I.TLambda a b cs -> extensionsInAll memo (a : b : cs)
    I.TVar _         -> (Set.empty, memo)
    I.TType _ _ _ xs -> extensionsInAll memo (A.toList xs)
    I.TUnit          -> (Set.empty, memo)
    I.TPair a b      -> extensionsInAll memo [a, b]
    I.TTriple a b c  -> extensionsInAll memo [a, b, c]
    I.TEmpty         -> (Set.empty, memo)
    I.TRecord fs     -> extensionsInAll memo (F.foldr (:) [] fs)
    I.TExtRec fs ext ->
      let
        (found, memo1) = extensionsInAll memo (F.foldr (:) [] fs)
      in
      (Set.insert ext found, memo1)

    I.TAlias home name _ xs (I.Aliased aliasBody) ->
      let
        (inner, memo1) =
          case Map.lookup (home, name) memo of
            Just known ->
              (known, memo)

            Nothing ->
              let
                (found, memo0) = extensionsIn memo aliasBody
              in
              (found, Map.insert (home, name) found memo0)

        passed = Set.fromList [ i | j <- Set.toList inner, I.TVar i <- [T.get j xs] ]
        (nested, memo2) = extensionsInAll memo1 (A.toList xs)
      in
      (Set.union passed nested, memo2)


extensionsInAll :: Memo -> [I.Type] -> (Set.Set T.Index, Memo)
extensionsInAll memo types =
    List.foldl' step (Set.empty, memo) types
  where
    step (found, m) t =
      let
        (more, m1) = extensionsIn m t
      in
      (Set.union found more, m1)



-- CANONICALIZE RECORD


type SrcField =
  (A.Located N.Name, Src.Type)


canFields :: Env.Env -> SrcField -> [SrcField] -> Result (F.Fields Can.Type)
canFields env f fs =
  case Dups.detect1 (\_ _ t -> t) E.DuplicateField $ List.foldl' add (one f) fs of
    Dups.Detector k ->
      k (F.fromOrdered (canType env)) throws
  where
    one   (A.At r n, t) = Dups.one1    n r (F.Ordered 0 t)
    add d (A.At r n, t) = Dups.insert1 n r (F.Ordered (fromIntegral (Dups.size1 d)) t) d


canExt :: A.Located T.Var -> Result (A.Located T.Index)
canExt (A.At r ext) =
  Result $ \vars ok _ ->
    case T.register ext vars of
      (i,vs) ->
        ok vs (A.At r i)



-- RESULT


newtype Result a =
  Result (forall r. Vars -> (Vars -> a -> r) -> (OOM.OneOrMore E.Problem -> r) -> r)


type Vars =
  T.Registry T.Var


throw :: E.Problem -> Result a
throw x =
  Result $ \_ _ err ->
    err (OOM.one x)


throws :: OOM.OneOrMore E.Problem -> Result a
throws xs =
  Result $ \_ _ err ->
    err xs


instance Functor Result where
  {-# INLINE fmap #-}
  fmap func (Result k) =
    Result $ \vars ok err ->
      let
        okF vs arg = ok vs (func arg)
      in
      k vars okF err


instance Applicative Result where
  {-# INLINE pure #-}
  pure a =
    Result $ \vars ok _ ->
      ok vars a

  {-# INLINE (<*>) #-}
  (<*>) (Result kF) (Result kA) =
    Result $ \vars ok err ->
      let
        okF vs func =
          let
            okA v arg = ok v (func arg)
          in
          kA vs okA err

        errF xs =
          kA vars (\_ _ -> err xs) (err . OOM.more xs)
      in
      kF vars okF errF


instance Monad Result where
  {-# INLINE (>>=) #-}
  (>>=) (Result kA) callback =
    Result $ \vars ok err ->
      let
        okA vs a =
          case callback a of
            Result kB -> kB vs ok err
      in
      kA vars okA err
