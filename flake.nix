{
  description = "A fork of the Elm compiler, built and checked with Nix";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { nixpkgs, ... }:
    let
      # The platforms nixpkgs builds Elm for.
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
      build = pkgs: import ./nix { inherit pkgs; };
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
