{
  autoPatchelfHook,
  fd,
  fetchurl,
  importNpmLock,
  lib,
  libxcb,
  makeWrapper,
  nodejs_22,
  ripgrep,
  source,
  stdenv,
  typescript,
  wl-clipboard,
  xclip,
}:

let
  nodejs = nodejs_22;
  packageJson = lib.importJSON (source + "/packages/coding-agent/package.json");
  # Lockfile root used by the Knolo installer. It pins the coding agent's
  # runtime dependency tree and is kept in sync with package-lock.json by
  # `pnpm run check:install-lock:coding-agent`.
  installLock = source + "/packages/coding-agent/install-lock";
  modelCatalogPin = lib.importJSON ./model-catalog.json;
  localCatalog = ./models.all.json;
  localCatalogMatchesPin =
    builtins.pathExists localCatalog
    && builtins.hashFile "sha256" localCatalog == lib.removePrefix "sha256-" modelCatalogPin.revision;
  modelCatalog =
    if localCatalogMatchesPin then
      localCatalog
    else
      fetchurl {
        name = "knolo-model-catalog.json";
        # Use the catalog pin already stored in this repository. Runtime catalog
        # fetches stay off; the CLI starts from the bundled model data.
        url = "https://github.com/HiveForensics-AI/Knolo-Agents/releases/download/model-catalog/${modelCatalogPin.revision}.json";
        sha256 = lib.removePrefix "sha256-" modelCatalogPin.revision;
      };
  knoloCoreStaging = fetchurl {
    name = "knolo-core-e8eefcfa.tar.gz";
    url = "https://github.com/HiveForensics-AI/knolo-core/archive/e8eefcfacabadbc831226b7ed7f9139a5d1486f9.tar.gz";
    sha256 = "b83365a10a9ff8e0a6e97932bab87d68f2c3a51d98b29faea18a2bcbea7403c8";
  };
  knoloNodeTypes = fetchurl {
    name = "types-node-22.19.19.tgz";
    url = "https://registry.npmjs.org/@types/node/-/node-22.19.19.tgz";
    sha256 = "c32937b40ab720ef6242de0bf4c8b8e48f1e4a29fbb4cb9d9f596471ee58d5c4";
  };
  knoloUndiciTypes = fetchurl {
    name = "undici-types-6.21.0.tgz";
    url = "https://registry.npmjs.org/undici-types/-/undici-types-6.21.0.tgz";
    sha256 = "cfa1a9a5e18988850e548f4f6b629c58da32dc32bebb116e58ea301e516fd16d";
  };

  # Built from the pinned staging tarball so importNpmLock never has to resolve
  # the gitignored .knolo-staging/runlog path from the flake source.
  knoloStagingRunlog = stdenv.mkDerivation {
    pname = "knolo-staging-runlog";
    version = "0.1.0";
    src = knoloCoreStaging;
    nativeBuildInputs = [
      nodejs
      typescript
    ];
    buildPhase = ''
      runHook preBuild
      # npm tarballs do not share one root directory: @types/node extracts to
      # "node v22.19", while undici-types extracts to "package".
      mkdir -p node_modules/@types/node node_modules/undici-types
      tar -xzf ${knoloNodeTypes} --strip-components=1 -C node_modules/@types/node
      tar -xzf ${knoloUndiciTypes} --strip-components=1 -C node_modules/undici-types
      (cd packages/core && tsc -p tsconfig.json && node scripts/copy-kar-schemas.mjs && node scripts/copy-composition-schemas.mjs && node scripts/copy-cortex-schemas.mjs)
      mkdir -p packages/runlog/node_modules/@knolo
      ln -sfn ../../../core packages/runlog/node_modules/@knolo/core
      (cd packages/runlog && tsc -p tsconfig.json --skipLibCheck)
      runHook postBuild
    '';
    installPhase = ''
      runHook preInstall
      mkdir -p "$out"
      node -e 'const fs=require("fs"); const manifest=JSON.parse(fs.readFileSync("packages/runlog/package.json","utf8")); delete manifest.devDependencies; delete manifest.scripts; fs.writeFileSync(process.argv[1], JSON.stringify(manifest,null,2)+"\n");' "$out/package.json"
      cp -R packages/runlog/dist "$out/dist"
      if [ -f packages/runlog/README.md ]; then
        cp packages/runlog/README.md "$out/README.md"
      fi
      runHook postInstall
    '';
  };

  workspacePackages = stdenv.mkDerivation {
    pname = "knolo-workspace-packages";
    inherit (packageJson) version;
    src = source;

    npmDeps = importNpmLock {
      npmRoot = source;
      packageSourceOverrides = {
        "node_modules/@knolo/runlog" = knoloStagingRunlog;
      };
    };
    npmRebuildFlags = [ "--ignore-scripts" ];

    nativeBuildInputs = [
      nodejs
      typescript
      importNpmLock.npmConfigHook
    ];

    # npm workspaces install every local package, including krun runners whose
    # os/cpu fields do not match this host. Drop those runners before npm ci.
    postPatch = ''
      node nix/skip-incompatible-krun.mjs
      mkdir -p .knolo-staging/runlog
      cp -R ${knoloStagingRunlog}/. .knolo-staging/runlog/
    '';

    buildPhase = ''
      runHook preBuild
      node packages/ai/scripts/hydrate-model-catalog.ts ${modelCatalog}
      node nix/build-offline.mjs
      runHook postBuild
    '';

    installPhase = ''
      runHook preInstall

      pack_package() {
        local package_dir="$1"
        local output_name="$2"
        local tarball

        tarball="$(cd "$package_dir" && npm pack --ignore-scripts --silent --pack-destination "$TMPDIR")"
        mv "$TMPDIR/$tarball" "$out/$output_name.tgz"
      }

      mkdir -p "$out"
      pack_package packages/telemetry telemetry
      pack_package packages/schema schema
      pack_package packages/ai ai
      pack_package packages/tui tui
      pack_package packages/agent agent
      pack_package packages/codemode codemode
      pack_package packages/mcp mcp
      pack_package packages/coding-agent coding-agent

      # The workspace package still points at the unpublished staging tree.
      # The installer lock omits that package, so the packed CLI tarball must too.
      mkdir -p "$TMPDIR/coding-agent-pack"
      tar -xzf "$out/coding-agent.tgz" -C "$TMPDIR/coding-agent-pack"
      node -e 'const fs=require("fs"); const path=process.argv[1]; const manifest=JSON.parse(fs.readFileSync(path,"utf8")); if (manifest.dependencies) delete manifest.dependencies["@knolo/runlog"]; if (manifest.optionalDependencies) delete manifest.optionalDependencies["@knolo/runlog"]; fs.writeFileSync(path, JSON.stringify(manifest,null,2)+"\n");' "$TMPDIR/coding-agent-pack/package/package.json"
      tar -czf "$out/coding-agent.tgz" -C "$TMPDIR/coding-agent-pack" package

      runHook postInstall
    '';
  };

  npmDeps = importNpmLock {
    npmRoot = installLock;
    # The install lock points internal packages at registry releases. Replace
    # them with the packages built from this checkout.
    packageSourceOverrides = {
      "node_modules/@knolo/agent-core" = workspacePackages + "/agent.tgz";
      "node_modules/@knolo/ai" = workspacePackages + "/ai.tgz";
      "node_modules/@knolo/codemode" = workspacePackages + "/codemode.tgz";
      "node_modules/@knolo/agent" = workspacePackages + "/coding-agent.tgz";
      "node_modules/@knolo/mcp-client" = workspacePackages + "/mcp.tgz";
      "node_modules/@knolo/schema" = workspacePackages + "/schema.tgz";
      "node_modules/@knolo/telemetry" = workspacePackages + "/telemetry.tgz";
      "node_modules/@knolo/tui" = workspacePackages + "/tui.tgz";
    };
  };
in
stdenv.mkDerivation {
  pname = "knolo-agent";
  inherit (packageJson) version;
  src = installLock;
  inherit npmDeps;

  npmRebuildFlags = [ "--ignore-scripts" ];

  nativeBuildInputs = [
    nodejs
    importNpmLock.npmConfigHook
    makeWrapper
  ]
  ++ lib.optionals stdenv.hostPlatform.isLinux [ autoPatchelfHook ];

  buildInputs = [ nodejs ] ++ lib.optionals stdenv.hostPlatform.isLinux [
    stdenv.cc.cc.lib
    libxcb
  ];

  dontBuild = true;
  dontStrip = true;

  installPhase = ''
    runHook preInstall

    mkdir -p "$out/lib/knolo-agent" "$out/bin"
    cp -R . "$out/lib/knolo-agent"

    # The wrapper runs Knolo Agent with an absolute Node path. Node is only on PATH so
    # Knolo Agent can find npm for package installs; append it so that shells started by the
    # bash tool keep the user's node/npm (e.g. from mise or nvm). fd, ripgrep,
    # and the clipboard tools are Knolo Agent's own dependencies and take precedence.
    makeWrapper ${nodejs}/bin/node "$out/bin/knolo-agent" \
      --add-flags "$out/lib/knolo-agent/node_modules/@knolo/agent/dist/bundle/cli.js" \
      --suffix PATH : ${lib.makeBinPath [ nodejs ]} \
      --prefix PATH : ${
        lib.makeBinPath (
          [
            fd
            ripgrep
          ]
          ++ lib.optionals stdenv.hostPlatform.isLinux [
            wl-clipboard
            xclip
          ]
        )
      }

    runHook postInstall
  '';

  doInstallCheck = true;
  installCheckPhase = ''
    runHook preInstallCheck
    test "$("$out/bin/knolo-agent" --version)" = "${packageJson.version}"
    # Load host-platform TUI helpers directly so missing native dependencies
    # fail the build rather than silently disabling clipboard support.
    ${nodejs}/bin/node -e \
      "const fs = require('node:fs');
       const path = require('node:path');
       const dir = '$out/lib/knolo-agent/node_modules/@knolo/tui/native/' + process.platform + '/prebuilds/' + process.platform + '-' + process.arch;
       if (fs.existsSync(dir)) {
         for (const file of fs.readdirSync(dir)) {
           if (file.endsWith('.node')) require(path.join(dir, file));
         }
       }"
    ${nodejs}/bin/node -e \
      "require('$out/lib/knolo-agent/node_modules/@silvia-odwyer/photon-node')"
    runHook postInstallCheck
  '';

  meta = {
    description = packageJson.description;
    homepage = "https://github.com/HiveForensics-AI/Knolo-Agents";
    license = lib.licenses.mit;
    mainProgram = "knolo-agent";
    platforms = [
      "aarch64-darwin"
      "aarch64-linux"
      "x86_64-darwin"
      "x86_64-linux"
    ];
    sourceProvenance = with lib.sourceTypes; [
      fromSource
      binaryNativeCode
    ];
  };
}
