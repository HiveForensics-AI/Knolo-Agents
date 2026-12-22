#!/bin/bash
# Builds Knolo Roam.app as it ships, locally (KNOLO-1375): this commit's Knolo Roam build (`npm run pieces:roam:local`, as
# CI's build-knolo-roam job makes it, without its trial), the payload assembled from it, the unsigned app, its signature
# from the inside out and the smoke test, one script each, in the order CI's jobs run them (KNOLO-1089); then the app
# starting its own Knolo end to end (the PackagedApp test plan, AppTests/LaunchTests.swift's start test, KNOLO-1198, and
# its start of a named Knolo picked in the menu bar item, KNOLO-1220: it takes the screen briefly). scripts/dmg.sh packs
# the result. The build goes into a folder of this run's own in $TMPDIR, removed at the end; it needs what the README's
# "Package" names, knolo-env's daemons in the checkout's packages/env/bin among it (scripts/nightly-daemons.sh puts the
# nightly's there), which the app carries.
#
#   ./scripts/package-app.sh   signed by the identity scripts/signing-identity.sh names (the environment, else .env),
#                              ad hoc without one
#
# Environment (optional): KNOLO_FEED_URL and KNOLO_SPARKLE_PUBLIC_KEY, the update channel's appcast and EdDSA public key,
# which scripts/build-app.sh puts into the app (KNOLO-1383). Without them the app has no updater.
set -euo pipefail
unset CDPATH
[ $# = 0 ] || {
	echo "usage: package-app.sh (the identity: scripts/signing-identity.sh)" >&2
	exit 1
}
cd "$(dirname "$0")/.."
build="$(mktemp -d "${TMPDIR:-/tmp}/knolo-roam-mac-build-XXXXXX")"
trap 'rm -rf "$build"' EXIT
(cd ../.. && npm run pieces:roam:local -- --out "$build")
./scripts/payload.sh "$build"
./scripts/build-app.sh
./scripts/sign-app.sh "build/Knolo Roam.app"
./scripts/smoke-app.sh "build/Knolo Roam.app"
# Derived data of its own, with no Debug products, besides the test emptying the DYLD_ paths XCTest points at them
# (README, "Starting the Knolo"). TEST_RUNNER_KNOLO_APP names the app just built, also when the environment names another.
# A plan whose selection names no test passes with none run (Xcode 27.2), so its two tests must have run.
TEST_RUNNER_KNOLO_APP="$PWD/build/Knolo Roam.app" xcodebuild test -scheme Knolo -testPlan PackagedApp \
	-destination 'platform=macOS,arch=arm64' -derivedDataPath build/apptests | tee build/apptests.log
grep -q "Executed 2 tests, with 0 failures" build/apptests.log || {
	echo "package-app.sh: the PackagedApp plan did not run exactly its two tests" >&2
	exit 1
}
du -sh "build/Knolo Roam.app"
