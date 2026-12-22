#!/bin/bash
# Puts the knolo-env daemons of Knolo Roam's latest nightly into <knolo-env folder>/bin, laid out as knolo-env's bin/
# (`knolo-env-<system>/knolo-env`, mode 755), for a local build of the app (scripts/package-app.sh), which needs every system's
# daemon and has no CI run that built them. Each piece is checked against the nightly's manifest (size and sha256)
# before it is unpacked; a bin/ there before is replaced. CI never uses this: its runs build the daemons from the
# commit (env-daemons.yml).
#
#   ./scripts/nightly-daemons.sh <knolo-env folder>     (usually the checkout's packages/env)
#
# KNOLO_INSTALLER_DL_BASE points it at another dl origin, as the installer's tests do.
set -euo pipefail
unset CDPATH
target="${1:?usage: nightly-daemons.sh <knolo-env folder>}"
base="${KNOLO_INSTALLER_DL_BASE:-https://downloads.knolo.example}/knolo-roam/nightly"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
curl -fsSL --max-time 60 "$base/manifest.json" -o "$work/manifest.json"
version="$(jq -r .knoloEnv "$work/manifest.json")"
mkdir "$work/bin"
jq -r '.pieces.knoloEnv | to_entries[] | "\(.key) \(.value.file) \(.value.sha256) \(.value.size)"' "$work/manifest.json" |
	while read -r system file sha256 size; do
		[[ "$file" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || {
			echo "nightly-daemons: the manifest names an odd file: $file" >&2
			exit 1
		}
		curl -fsSL --max-time 300 "$base/files/$file" -o "$work/$file"
		[ "$(stat -f %z "$work/$file")" = "$size" ] && [ "$(shasum -a 256 <"$work/$file" | cut -c1-64)" = "$sha256" ] || {
			echo "nightly-daemons: $file is not what the manifest says" >&2
			exit 1
		}
		tar -xzf "$work/$file" -C "$work/bin"
		[ -f "$work/bin/knolo-env-$system/knolo-env" ] || [ -f "$work/bin/knolo-env-$system/knolo-env.exe" ] || {
			echo "nightly-daemons: $file holds no daemon for $system" >&2
			exit 1
		}
	done
chmod -R 755 "$work/bin"
mkdir -p "$target"
rm -rf "${target:?}/bin"
mv "$work/bin" "$target/bin"
echo "knolo-env $version's daemons in $target/bin"
