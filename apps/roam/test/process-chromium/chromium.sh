#!/bin/sh
# The process-Chromium test's CHROMIUM_BIN (`test/browser.test.ts`): records each launch (its pid and arguments) in
# $KNOLO_ROAM_CHROMIUM_LAUNCHES, then runs the real one ($KNOLO_ROAM_REAL_CHROMIUM) in its place (`exec`: the same pid).
echo "$$ $*" >> "$KNOLO_ROAM_CHROMIUM_LAUNCHES"
exec "$KNOLO_ROAM_REAL_CHROMIUM" "$@"
