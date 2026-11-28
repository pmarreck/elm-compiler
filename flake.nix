{
  description = "A fork of the Elm compiler, built and checked with Nix";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  # performance-profile, which ./big_o and ./bm run (development shell only).
  inputs.performance-profiling.url = "github:pmarreck/performance_profiling";

  outputs =
    { nixpkgs, performance-profiling, ... }:
    let
      # The platforms nixpkgs builds Elm for.
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
      build =
        pkgs:
        import ./nix {
          inherit pkgs;
          performanceProfile = performance-profiling.packages.${pkgs.stdenv.hostPlatform.system}.default;
        };
    in
    {
      packages = forAllSystems (pkgs: rec {
        elm = (build pkgs).elm;
        default = elm;
      });

      checks = forAllSystems (pkgs: (build pkgs).checks);

      devShells = forAllSystems (pkgs: {
        default = (build pkgs).devShell;
      });

      formatter = forAllSystems (pkgs: pkgs.nixfmt);
    };
}
