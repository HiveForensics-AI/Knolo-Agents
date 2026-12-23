#!/usr/bin/env node

// The published @knolo/env tarball must ship every release daemon. CI copies
// those binaries into bin/ before publish. A local debug build is not enough.

import { existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const bin = join(dirname(fileURLToPath(import.meta.url)), "..", "bin");
const expected = [
	["linux-x64", "knolo-env"],
	["linux-arm64", "knolo-env"],
	["android-arm64", "knolo-env"],
	["android-x64", "knolo-env"],
	["darwin-arm64", "knolo-env"],
	["darwin-x64", "knolo-env"],
	["windows-x64", "knolo-env.exe"],
	["windows-arm64", "knolo-env.exe"],
];

const missing = [];
for (const [name, binary] of expected) {
	const path = join(bin, `knolo-env-${name}`, binary);
	if (!existsSync(path) || statSync(path).size === 0) missing.push(path);
}

if (missing.length > 0) {
	console.error("The @knolo/env package is missing release daemons:");
	for (const path of missing) console.error(`  ${path}`);
	console.error("Download the knolo-env-* CI artifacts into packages/env/bin before publishing.");
	process.exit(1);
}

console.log(`Found ${expected.length} knolo-env release daemons.`);
