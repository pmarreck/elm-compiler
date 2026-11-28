{-# LANGUAGE EmptyDataDecls #-}
module Root
  ( Root
  , pwd
  , findRoot
  --
  , Stuff
  , getStuff
  --
  , elm_json
  , src
  , readme
  , license
  --
  , details
  , interfaces
  , objects
  , building
  , elmi
  , elmo
  --
  , Path(..)
  , toAbsolutePath
  , toRelativePath
  , toOriginalPath
  --
  , PROJECT
  , withRootLock
  , PACKAGES
  , withRegistryLock
  --
  , PackageCache
  , getPackageCache
  , registry
  , package
  , packageRoot
  , artifacts
  --
  , getReplCache
  , getReplTmpRoot
  --
  , prepublishDir
  --
  , ElmHome(..)
  , getElmHome
  )
  where


import qualified System.Directory as Dir
import qualified System.Environment as Env
import qualified System.FileLock as Lock
import qualified System.FilePath as FP
import System.FilePath ((</>), (<.>))

import qualified File

import qualified AST.Prim.Module as Module
import qualified Elm.Package as Pkg
import qualified Elm.Version as V



-- ROOT


newtype Root = Root FilePath


pwd :: IO Root
pwd =
  Root <$> Dir.getCurrentDirectory


findRoot :: IO (Maybe Root)
findRoot =
  do  dir <- Dir.getCurrentDirectory
      findRootHelp (FP.splitDirectories dir)


findRootHelp :: [String] -> IO (Maybe Root)
findRootHelp dirs =
  case dirs of
    [] ->
      return Nothing

    _:_ ->
      do  exists <- Dir.doesFileExist (FP.joinPath dirs </> "elm.json")
          if exists
            then return $ Just $ Root $ FP.joinPath dirs
            else findRootHelp (init dirs)



-- BUILD
--
-- Stock Elm names its compiled caches after the compiler's version alone and
-- reuses whatever any compiler of that version left there. This fork reports
-- upstream's version, so that projects and packages need no edits to use it,
-- and naming its caches the same way would mix its compiled code with stock
-- Elm's: a project switching to the fork for a code-generation fix would keep
-- stock Elm's output for every unchanged module. So compiled code (elm-stuff
-- and package artifacts) is named after the compiler's own source as well.
-- Downloaded package sources and the registry hold no compiled code and stay
-- shared under the version.
--
-- The Nix build substitutes a hash of the exact source it compiles for "dev"
-- below, so builds of different sources never share compiled code. Other
-- builds, such as `cabal build` while developing, all use "dev".


build :: String
build = "dev"



-- STUFF


newtype Stuff = Stuff FilePath


getStuff :: Root -> IO Stuff
getStuff (Root root) =
  do  let dir = root </> "elm-stuff" </> (V.toChars V.compiler ++ "-" ++ build)
      Dir.createDirectoryIfMissing True dir
      return (Stuff dir)



-- PATHS


elm_json :: Root -> FilePath
src      :: Root -> FilePath
readme   :: Root -> FilePath
license  :: Root -> FilePath

elm_json (Root root) = root </> "elm.json"
src      (Root root) = root </> "src"
readme   (Root root) = root </> "README.md"
license  (Root root) = root </> "LICENSE"


details    :: Stuff -> FilePath
interfaces :: Stuff -> FilePath
objects    :: Stuff -> FilePath

details    (Stuff stuff) = stuff </> "d.dat"
interfaces (Stuff stuff) = stuff </> "i.dat"
objects    (Stuff stuff) = stuff </> "o.dat"


-- | Present while a build writes compiled modules, from just before the first
-- one until d.dat records them (see INTERRUPTED BUILDS in Build).
building :: Stuff -> FilePath
building (Stuff stuff) = stuff </> "building"


elmi :: Stuff -> Module.Name -> FilePath
elmo :: Stuff -> Module.Name -> FilePath

elmi (Stuff stuff) name = stuff </> Module.toDashPath name <.> "elmi"
elmo (Stuff stuff) name = stuff </> Module.toDashPath name <.> "elmo"



-- PATH


data Path
  = Absolute FilePath
  | Relative FilePath
  deriving (Eq)


toAbsolutePath :: Root -> Path -> FilePath
toAbsolutePath (Root root) path =
  case path of
    Absolute dir -> dir
    Relative dir -> root </> dir


toRelativePath :: Root -> FilePath -> FilePath
toRelativePath (Root root) path =
  FP.makeRelative root path


toOriginalPath :: Path -> FilePath
toOriginalPath path =
  case path of
    Absolute dir -> dir
    Relative dir -> dir



-- LOCK


data PROJECT


withRootLock :: Root -> (File.Writer t -> Stuff -> IO a) -> IO a
withRootLock root callback =
  File.withWriter $ \writer ->
    do  stuff@(Stuff dir) <- getStuff root
        Lock.withFileLock (dir </> "lock") Lock.Exclusive (\_ -> callback writer stuff)



-- REGISTRY LOCK
--
-- PERF since many artifacts are guaranteed to be the same every time, maybe try
-- to find a way to write temporary files and then move them into place. If two
-- processes overwrite each other that should be okay.


data PACKAGES


withRegistryLock :: PackageCache -> (File.Writer PACKAGES -> IO a) -> IO a
withRegistryLock (PackageCache dir) callback =
  File.withWriter $ \writer ->
    Lock.withFileLock (dir </> "lock") Lock.Exclusive (\_ -> callback writer)



-- PACKAGE CACHES


newtype PackageCache = PackageCache FilePath


getPackageCache :: IO PackageCache
getPackageCache =
  PackageCache <$> getCacheDir "packages"


registry :: PackageCache -> FilePath
registry (PackageCache dir) =
  dir </> "registry.dat"


package :: PackageCache -> Pkg.Name -> V.Version -> FilePath
package (PackageCache dir) name version =
  dir </> Pkg.toFilePath name </> V.toChars version


packageRoot :: PackageCache -> Pkg.Name -> V.Version -> Root
packageRoot c p v =
  Root (package c p v)


-- | A package's compiled artifacts, named after this build (see BUILD).
artifacts :: PackageCache -> Pkg.Name -> V.Version -> FilePath
artifacts c p v =
  package c p v </> ("artifacts-" ++ build ++ ".dat")



-- CACHE


getReplCache :: IO FilePath
getReplCache =
  getCacheDir "repl"


getReplTmpRoot :: IO Root
getReplTmpRoot =
  do  dir <- getCacheDir "repl"
      return $ Root (dir </> "tmp")


getCacheDir :: FilePath -> IO FilePath
getCacheDir projectName =
  do  (ElmHome home) <- getElmHome
      let root = home </> V.toChars V.compiler </> projectName
      Dir.createDirectoryIfMissing True root
      return root



-- PUBLISH


prepublishDir :: Root -> (Root, FilePath)
prepublishDir (Root root) =
    (Root dir, dir)
  where
    dir = root </> "prepublish"



-- ELM HOME


newtype ElmHome =
  ElmHome FilePath


getElmHome :: IO ElmHome
getElmHome =
  do  maybeCustomHome <- Env.lookupEnv "ELM_HOME"
      case maybeCustomHome of
        Just customHome -> return $ ElmHome customHome
        Nothing -> ElmHome <$> Dir.getAppUserDataDirectory "elm"

