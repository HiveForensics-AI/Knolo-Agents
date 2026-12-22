#!/bin/bash
# Builds Knolo Roam.app as it ships, unsigned (KNOLO-1375): a Release build without code signing, with the payload
# (scripts/payload.sh, which runs first: Node and this commit's Knolo Roam) in Contents/Resources/runtime. This is CI's
# build job, which holds no key (KNOLO-1089); scripts/sign-app.sh signs the result. The artifact travels as an archive
# that keeps file modes (`ditto -c -k --keepParent`), not as loose files.
#
# The update channel comes from the environment (KNOLO-1383): KNOLO_FEED_URL, its appcast, and KNOLO_SPARKLE_PUBLIC_KEY, its
# EdDSA public key, go into the app's Info.plist (SUFeedURL, SUPublicEDKey): both, or neither, for an app with no
# updater; one alone fails the build.
#
# The version is the commit's (KNOLO-1218, KNOLO-1384): CFBundleVersion its committer time in UTC to the minute
# (`202612100214`), which Sparkle orders builds by, the short version that day (`2026.12.10`), the one people read.
# scripts/channel.sh makes the same version from GitHub's committer time, so a change here changes it there too.
#
#   ./scripts/build-app.sh   → build/Knolo Roam.app, unsigned (build/runtime must exist)
set -euo pipefail
unset CDPATH
cd "$(dirname "$0")/.."
case "${KNOLO_FEED_URL:+feed}/${KNOLO_SPARKLE_PUBLIC_KEY:+key}" in
	feed/ | /key) echo "build-app: KNOLO_FEED_URL and KNOLO_SPARKLE_PUBLIC_KEY go together: set both, or neither" >&2 && exit 1 ;;
esac
[ -d build/runtime ] || {
	echo "build-app: build/runtime is missing (scripts/payload.sh makes it)" >&2
	exit 1
}
versions="$(TZ=UTC git log -1 --format=%cd --date='format-local:%Y%m%d%H%M %Y.%m.%d')"
read -r version short_version <<<"$versions"

xcodebuild -quiet -scheme Knolo -configuration Release -derivedDataPath build/dd CODE_SIGNING_ALLOWED=NO \
	KNOLO_FEED_URL="${KNOLO_FEED_URL:-}" KNOLO_SPARKLE_PUBLIC_KEY="${KNOLO_SPARKLE_PUBLIC_KEY:-}" \
	CURRENT_PROJECT_VERSION="$version" MARKETING_VERSION="$short_version" build
app="build/Knolo Roam.app"
rm -rf "$app"
ditto "build/dd/Build/Products/Release/Knolo Roam.app" "$app"
ditto build/runtime "$app/Contents/Resources/runtime"
echo "$app"
