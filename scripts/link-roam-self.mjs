// pnpm does not link a workspace package into its own node_modules. Roam plugins
// sit under apps/roam/plugins/package.json, so Node walks up and needs
// apps/roam/node_modules/@knolo/roam to resolve `@knolo/roam/*`.
import { lstatSync, mkdirSync, symlinkSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const scope = join(root, "apps", "roam", "node_modules", "@knolo");
const link = join(scope, "roam");

mkdirSync(scope, { recursive: true });
try {
	const stat = lstatSync(link);
	if (stat.isSymbolicLink() || stat.isDirectory()) process.exit(0);
	unlinkSync(link);
} catch (error) {
	if (error && typeof error === "object" && "code" in error && error.code !== "ENOENT") throw error;
}
symlinkSync("../..", link);
