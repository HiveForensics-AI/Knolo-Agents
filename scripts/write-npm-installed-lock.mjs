// pnpm does not write npm's node_modules/.package-lock.json. Knolo Roam's restart
// check compares that file with package-lock.json, so a pnpm install records the
// same package entries npm would have written.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const lockPath = join(root, "package-lock.json");
const installedPath = join(root, "node_modules", ".package-lock.json");

const lock = JSON.parse(readFileSync(lockPath, "utf8"));
const packages = { ...(lock.packages ?? {}) };
delete packages[""];
mkdirSync(join(root, "node_modules"), { recursive: true });
writeFileSync(installedPath, `${JSON.stringify({ lockfileVersion: lock.lockfileVersion ?? 3, packages }, null, "\t")}\n`);
