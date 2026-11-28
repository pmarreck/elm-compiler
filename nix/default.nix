# Builds the Elm compiler from this repository's source and defines the
# flake's checks. The Haskell side uses the GHC 9.8 package set and the
# dependency overrides nixpkgs uses for its own Elm.
{ pkgs, performanceProfile }:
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

  # Names this build's compiled caches (elm-stuff/<version>-<key>/ and each
  # package's artifacts-<key>.dat; see BUILD in builder/src/Root.hs): part of
  # the store hash of exactly the source the compiler is built from. It
  # changes whenever that source does, and only then, so no two different
  # compilers share compiled code and stock Elm's caches are never read.
  buildKey = builtins.substring 11 12 "${elmSource}";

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
  compileTestsElmJson = requireProject {
    elmJson = ../tests/compile/elm.json;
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

  # Each pinned Elm package, unpacked from its GitHub release archive.
  elmPackageTrees = lib.mapAttrs (
    name: info:
    pkgs.stdenvNoCC.mkDerivation {
      name = "${lib.replaceStrings [ "/" ] [ "-" ] name}-${info.version}";
      src = pkgs.fetchurl {
        url = "https://github.com/${name}/archive/${info.version}.tar.gz";
        inherit (info) sha256;
      };
      dontConfigure = true;
      dontBuild = true;
      installPhase = ''cp -r . "$out"'';
    }
  ) reactorSources;

  # Shell snippet that lays out an offline package cache in ./.elm and points
  # ELM_HOME at it. `placeTree tree dir` puts one package's tree at dir and
  # `placeFile file path` puts registry.dat at path. The compiler writes build
  # artifacts into each package's directory, so dir must end up writable.
  layoutElmHome =
    { placeTree, placeFile }:
    let
      packages = "$ELM_HOME/${version}/packages";
    in
    ''
      export ELM_HOME="$PWD/.elm"
      mkdir -p "${packages}"
    ''
    + lib.concatStrings (
      lib.mapAttrsToList (name: tree: ''
        mkdir -p "${packages}/${name}"
        ${placeTree tree "${packages}/${name}/${reactorSources.${name}.version}"}
      '') elmPackageTrees
    )
    + placeFile registryDat "${packages}/registry.dat";

  # Inside a derivation: writable copies.
  elmHome = layoutElmHome {
    placeTree = tree: dir: ''
      cp -R ${tree} "${dir}"
      chmod -R u+w "${dir}"
    '';
    placeFile = file: path: ''cp ${file} "${path}"'';
  };

  # In the development shell: a real directory per package whose entries link
  # into the store, so the store is read in place and artifacts can be added.
  elmHomeLinks = layoutElmHome {
    placeTree = tree: dir: ''
      mkdir -p "${dir}"
      for entry in ${tree}/*; do ln -s "$entry" "${dir}/"; done
    '';
    placeFile = file: path: ''ln -s ${file} "${path}"'';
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
            postPatch = (drv.postPatch or "") + ''
              substituteInPlace builder/src/Root.hs --replace-fail 'build = "dev"' 'build = "${buildKey}"'
            '';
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
      performanceProfile
      pkgs.cabal-install
      pkgs.cabal2nix
      pkgs.elm2nix
      pkgs.nodejs
    ];
    # `cabal build` compiles the reactor's Elm front end through Template
    # Haskell, so it needs the same offline package cache as the Nix build.
    # Lay it out in ./.elm (ignored by Git) when the shell starts at the
    # repository root, and point ELM_HOME there. Delete .elm to refresh it
    # after the pinned packages change.
    shellHook = ''
      if [ -f elm.cabal ]; then
        if [ ! -e .elm/${version}/packages/registry.dat ]; then
          ( ${elmHomeLinks} )
        fi
        export ELM_HOME="$PWD/.elm"
      fi
    '';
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
            if [ "$got" != "3 shapes, area 16 (even), triangle 6" ]; then
              echo "$mode build printed '$got', expected '3 shapes, area 16 (even), triangle 6'" >&2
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

    # Compiles each program in tests/compile/cases and compares the reports
    # with the expected ones; programs without an expected report must
    # compile. A compiler crash fails the check.
    compile =
      pkgs.runCommand "elm-compile-tests"
        {
          nativeBuildInputs = [
            elm
            pkgs.jq
          ];
        }
        ''
          ${elmHome}
          cp -r ${../tests/compile} tests
          chmod -R u+w tests
          cp ${compileTestsElmJson} tests/elm.json
          bash tests/run elm
          touch "$out"
        '';

    # Damages each file the compiler caches in elm-stuff in turn and requires
    # the next build to rebuild or report CORRUPT CACHE, never to hang. Then
    # requires the compiler to ignore code compiled where stock Elm of the
    # same version keeps it, and a build after an interrupted one to still
    # report a type error.
    cache =
      pkgs.runCommand "elm-cache-tests"
        {
          nativeBuildInputs = [ elm ];
        }
        ''
          ${elmHome}
          mkdir -p repo/tests/cache repo/nix
          cp ${../tests/cache/run} repo/tests/cache/run
          cp ${../tests/cache/separate} repo/tests/cache/separate
          cp ${../tests/cache/interrupted} repo/tests/cache/interrupted
          cp -r ${./smoke} repo/nix/smoke
          chmod -R u+w repo
          cp ${smokeElmJson} repo/nix/smoke/elm.json
          bash repo/tests/cache/run elm
          bash repo/tests/cache/separate elm
          bash repo/tests/cache/interrupted elm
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
  }
  // lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
    # tests/perf/adapter's work oracle, which ./big_o and ./bm rely on: the
    # real compiler is reported correct, compilers that skip work or fail are
    # not. The measurements themselves run outside the sandbox. Then
    # tests/perf/growth: allocation, which does not depend on timing, must
    # grow about linearly with a module's size. Both compile in a network
    # namespace without network (unshare), so this check is Linux-only.
    perf =
      pkgs.runCommand "elm-perf-adapter-check"
        {
          nativeBuildInputs = [
            elm
            pkgs.util-linux
          ];
        }
        ''
          ${elmHome}
          mkdir -p repo/tests/perf repo/tests/compile repo/reactor
          cp ${../tests/perf/adapter} repo/tests/perf/adapter
          cp ${../tests/perf/generate} repo/tests/perf/generate
          cp ${../tests/perf/check} repo/tests/perf/check
          cp ${../tests/perf/growth} repo/tests/perf/growth
          cp ${compileTestsElmJson} repo/tests/compile/elm.json
          cp -r ${../reactor/src} repo/reactor/src
          cp ${../reactor/elm.json} repo/reactor/elm.json
          chmod -R u+w repo
          patchShebangs repo/tests/perf
          bash repo/tests/perf/check elm
          bash repo/tests/perf/growth elm
          touch "$out"
        '';
  };
}
