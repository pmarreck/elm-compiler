-- Writes registry.dat, the compiler's package index, listing exactly the
-- packages and versions given on standard input, one `author/project X.Y.Z`
-- per line.
--
-- The Nix build needs this file offline: Template Haskell compiles the
-- reactor's Elm front end during the Haskell build, and without a readable
-- registry the compiler tries to download one.
--
-- The layout mirrors eRegistry and eKnownVersions (builder/src/Deps/Registry.hs),
-- eName (compiler/src/Elm/Package.hs) and eVersion (compiler/src/Elm/Version.hs),
-- using the compiler's own Bytes.Encode. Importing those modules directly would
-- pull in most of the compiler. If the layout drifts, the compiler reports the
-- file as corrupt and tries the network, which fails inside the build sandbox,
-- so the Nix build of the compiler fails.
module Main (main) where

import qualified Data.ByteString.Builder as B
import qualified Data.Map.Strict as Map
import System.Exit (die)
import System.IO (hSetBinaryMode, stdout)
import Text.Read (readMaybe)

import qualified Bytes.Encode as E
import qualified String as S


-- Ordered like Elm.Package.Name: author, then project, each lexically. The
-- decoder rebuilds the map with Map.fromDistinctDescList, so entries must be
-- written in exactly this order.
data Name = Name S.String S.String

instance Eq Name where
  a == b = compare a b == EQ

instance Ord Name where
  compare (Name a p) (Name a' p') =
    case S.compareLexical a a' of
      EQ -> S.compareLexical p p'
      ne -> ne


data Version = Version Int Int Int


main :: IO ()
main =
  do  input <- getContents
      entries <- traverse parseLine (filter (not . null) (lines input))
      let registry = Map.fromListWith duplicate [ (n, Right v) | (n, v) <- entries ]
      versions <- traverse (either die return) registry
      hSetBinaryMode stdout True
      -- Each package has a newest version and no previous ones, so the count
      -- (eRegistry's first field) is the number of packages.
      B.hPutBuilder stdout $
        E.int (Map.size versions) <> E.dict32 eName eKnownVersions versions
  where
    duplicate _ _ = Left "a package is listed more than once"


parseLine :: String -> IO (Name, Version)
parseLine line =
  case words line of
    [name, version]
      | (author, '/' : project) <- break (== '/') name
      , not (null author), not (null project)
      , Just v <- parseVersion version ->
          return (Name (S.fromChars author) (S.fromChars project), v)
    _ ->
      die ("expected `author/project X.Y.Z`, got: " ++ line)


parseVersion :: String -> Maybe Version
parseVersion str =
  case traverse readMaybe (splitOn '.' str) of
    Just [major, minor, patch]
      | all (>= 0) [major, minor, patch] -> Just (Version major minor patch)
    _ -> Nothing


splitOn :: Char -> String -> [String]
splitOn c str =
  case break (== c) str of
    (chunk, []) -> [chunk]
    (chunk, _ : rest) -> chunk : splitOn c rest


eName :: Name -> B.Builder
eName (Name author project) =
  E.string8 author <> E.string8 project


-- A newest version and an empty list of previous versions.
eKnownVersions :: Version -> B.Builder
eKnownVersions version =
  eVersion version <> E.list32 eVersion []


eVersion :: Version -> B.Builder
eVersion (Version major minor patch) =
  if major < 255 && minor < 256 && patch < 256
  then E.u8 (fromIntegral major) <> E.u8 (fromIntegral minor) <> E.u8 (fromIntegral patch)
  else E.u8 255 <> E.u16 (fromIntegral major) <> E.u16 (fromIntegral minor) <> E.u16 (fromIntegral patch)
