# Builds the Elm compiler from this repository's source and defines the
# flake's checks. The Haskell side uses the GHC 9.8 package set and the
# dependency overrides nixpkgs uses for its own Elm.
{ pkgs }:
let
  inherit (pkgs) lib;
  inherit (pkgs.haskell.lib.compose) doJailbreak overrideCabal;

  # The compiler reports the version in elm.cabal (through Paths_elm) and
  # reads packages from $ELM_HOME/<that version>/. Derive it here instead of
  # repeating it, so changing the version cannot leave the build behind.
  version =
    let
      lines = lib.splitString "\n" (builtins.readFile ../elm.cabal);
      found = lib.filter (m: m != null) (
        map (builtins.match "version:[[:space:]]*([0-9]+\\.[0-9]+\\.[0-9]+)[[:space:]]*") lines
      );
    in
    if builtins.length found == 1 then
      builtins.head (builtins.head found)
    else
      throw "elm.cabal must have exactly one top-level `version: X.Y.Z` line";

  # Only what the Haskell build reads. reactor/ is included because Template
  # Haskell compiles the reactor's Elm front end into the executable.
  elmSource = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.unions [
      ../elm.cabal
      ../LICENSE
      ../builder
      ../compiler
      ../reactor
      ../src
      ../terminal
    ];
  };

  # Elm packages for the reactor build and the smoke test, generated from
  # reactor/elm.json by nix/update-generated.
  reactorSources = import ./reactor-elm-srcs.nix;

  # Every package and exact version an application's elm.json pins.
  pinnedBy =
    manifest:
    lib.foldl' (acc: section: acc // ((manifest.${section.name} or { }).${section.kind} or { })) { } [
      {
        name = "dependencies";
        kind = "direct";
      }
      {
        name = "dependencies";
        kind = "indirect";
      }
      {
        name = "test-dependencies";
        kind = "direct";
      }
      {
        name = "test-dependencies";
        kind = "indirect";
      }
    ];

  # Fails evaluation when an Elm project disagrees with the compiler version
  # or with the pinned sources. The reactor must match them exactly; other
  # projects may use a subset.
  requireProject =
    { elmJson, exact }:
    let
      manifest = builtins.fromJSON (builtins.readFile elmJson);
      wanted = pinnedBy manifest;
      have = lib.mapAttrs (_: info: info.version) reactorSources;
      matches =
        if exact then
          wanted == have
        else
          lib.all (name: have.${name} or null == wanted.${name}) (builtins.attrNames wanted);
    in
    if manifest."elm-version" != version then
      throw "${toString elmJson} says elm-version ${manifest."elm-version"}, but elm.cabal says ${version}. They must agree."
    else if !matches then
      throw "nix/reactor-elm-srcs.nix does not match ${toString elmJson}. Run nix/update-generated."
    else
      elmJson;

  reactorElmJson = requireProject {
    elmJson = ../reactor/elm.json;
    exact = true;
  };
  smokeElmJson = requireProject {
    elmJson = ./smoke/elm.json;
    exact = false;
  };

  # registry.dat is the compiler's package index. It is generated from the
  # pinned sources instead of committed, so it cannot drift from them. This
  # compiler's binary layout differs from Elm 0.19.1's, which elm2nix writes,
  # so nix/registry-dat/Main.hs writes it with the compiler's own encoder.
  registryDat =
    pkgs.runCommand "elm-registry.dat"
      {
        nativeBuildInputs = [ haskellPackages.ghc ];
        src = lib.fileset.toSource {
          root = ../.;
          fileset = lib.fileset.unions [
            ../src/utils
            ./registry-dat
          ];
        };
        packages = lib.concatStrings (
          lib.mapAttrsToList (name: info: "${name} ${info.version}\n") reactorSources
        );
        passAsFile = [ "packages" ];
      }
      ''
        ghc -O0 -XHaskell2010 -i"$src/src/utils" -outputdir build -o registry-dat \
          "$src/nix/registry-dat/Main.hs"
        ./registry-dat < "$packagesPath" > "$out"
      '';

  # Shell snippet that lays out an offline ELM_HOME in the current directory.
  elmHome = pkgs.elmPackages.fetchElmDeps {
    elmPackages = reactorSources;
    elmVersion = version;
    inherit registryDat;
  };

  haskellPackages = pkgs.haskell.packages.ghc98.override {
    overrides = self: _super: {
      elm =
        overrideCabal
          (drv: {
            version =
              if drv.version == version then
                drv.version
              else
                throw "nix/elm.nix is for Elm ${drv.version}, but elm.cabal says ${version}. Run nix/update-generated.";
            src = elmSource;
            # nixpkgs disables parallel module builds for Elm because they break
            # its compilation most of the time.
            enableParallelBuilding = false;
            preConfigure = elmHome;
            buildTools = (drv.buildTools or [ ]) ++ [ pkgs.makeWrapper ];
            # `elm repl` runs the generated JavaScript with node.
            postInstall = ''
              wrapProgram "$out/bin/elm" --prefix PATH : ${lib.makeBinPath [ pkgs.nodejs ]}
            '';
            description = "Elm compiler, built from this fork";
          })
          (
            self.callPackage ./elm.nix {
              # elm.cabal requires ansi-wl-pprint < 1, and nixpkgs ships 1.x. nixpkgs
              # builds its Elm with this release and a relaxed ansi-terminal bound.
              # Only elm gets it: overriding it for the whole package set would
              # change test-framework and everything built on it, so those packages
              # would no longer come from the binary cache.
              ansi-wl-pprint = doJailbreak (self.callPackage ./ansi-wl-pprint.nix { });
            }
          );
    };
  };

  elm = haskellPackages.elm;
in
{
  inherit elm version;

  devShell = haskellPackages.shellFor {
    packages = p: [ p.elm ];
    nativeBuildInputs = [
      pkgs.cabal-install
      pkgs.cabal2nix
      pkgs.elm2nix
      pkgs.nodejs
    ];
  };

  checks = {
    build = elm;

    # Compiles a small program with the built compiler, in development and
    # --optimize modes, runs the output with node, and requires a type error
    # to be reported as one.
    smoke =
      pkgs.runCommand "elm-smoke-test"
        {
          nativeBuildInputs = [
            elm
            pkgs.nodejs
          ];
        }
        ''
          ${elmHome}
          cp -r ${./smoke} project
          chmod -R u+w project
          cp ${smokeElmJson} project/elm.json
          cd project

          reported="$(elm --version)"
          if [ "$reported" != "${version}" ]; then
            echo "elm --version printed '$reported', expected ${version}" >&2
            exit 1
          fi

          for mode in dev optimize; do
            if [ "$mode" = optimize ]; then flags=--optimize; else flags=; fi
            elm make src/Main.elm $flags --output="$mode.js"
            got="$(node run.js "$mode.js" 3)"
            if [ "$got" != "3 shapes, area 16" ]; then
              echo "$mode build printed '$got', expected '3 shapes, area 16'" >&2
              exit 1
            fi
          done

          if elm make src/Broken.elm --output=/dev/null > broken.log 2>&1; then
            echo "src/Broken.elm compiled, but it has a type error" >&2
            exit 1
          fi
          if ! grep -q 'TYPE MISMATCH' broken.log; then
            cat broken.log >&2
            echo "src/Broken.elm failed without a TYPE MISMATCH report" >&2
            exit 1
          fi

          touch "$out"
        '';

    # nix/elm.nix is cabal2nix output for elm.cabal. Regenerating it here
    # catches an elm.cabal change, such as a new dependency, that was not
    # carried into the Nix build.
    generated =
      pkgs.runCommand "elm-generated-nix-is-current" { nativeBuildInputs = [ pkgs.cabal2nix ]; }
        ''
          export HOME="$TMPDIR"
          cp -r ${elmSource} source
          chmod -R u+w source
          (cd source && cabal2nix .) > elm.nix
          if ! diff -u ${./elm.nix} elm.nix; then
            echo "nix/elm.nix no longer matches elm.cabal. Run nix/update-generated." >&2
            exit 1
          fi
          touch "$out"
        '';
  };
}
