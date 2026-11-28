{ mkDerivation, ansi-terminal, ansi-wl-pprint, array, base, binary
, bytestring, containers, crypton, directory, edit-distance
, filelock, filepath, ghc-prim, haskeline, HTTP, http-client
, http-client-tls, http-types, language-glsl, lib, mtl, network
, parsec, process, scientific, SHA, snap-core, snap-server
, template-haskell, time, unordered-containers, utf8-string
, zip-archive
}:
mkDerivation {
  pname = "elm";
  version = "0.19.4";
  src = ./.;
  isLibrary = false;
  isExecutable = true;
  executableHaskellDepends = [
    ansi-terminal ansi-wl-pprint array base binary bytestring
    containers crypton directory edit-distance filelock filepath
    ghc-prim haskeline HTTP http-client http-client-tls http-types
    language-glsl mtl network parsec process scientific SHA snap-core
    snap-server template-haskell time unordered-containers utf8-string
    zip-archive
  ];
  homepage = "https://elm-lang.org";
  license = lib.meta.getLicenseFromSpdxId "BSD-3-Clause";
  mainProgram = "elm";
}
