#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { MODEL_CATALOG_REVISION_RE, MODEL_CATALOG_SCHEMA_VERSION } from "./model-catalog-protocol.ts";
import { MINIMUM_KNOLO_VERSION } from "./model-catalog-minimum-version.mjs";

const RELEASE_TAG = "model-catalog";
const DEFAULT_REPO = "HiveForensics-AI/Knolo-Agents";

function parseArgs(args) {
	const options = {
		input: undefined,
		repo: process.env.GITHUB_REPOSITORY?.trim() || DEFAULT_REPO,
		dryRun: false,
	};

	for (let index = 0; index < args.length; index++) {
		const arg = args[index];
		if (arg === "--dry-run") {
			options.dryRun = true;
			continue;
		}
		if (arg === "--input" || arg === "--repo") {
			const value = args[++index];
			if (!value) throw new Error(`${arg} requires a value`);
			options[arg === "--input" ? "input" : "repo"] = value;
			continue;
		}
		throw new Error(`Unknown argument: ${arg}`);
	}

	if (!options.input) throw new Error("--input is required");
	return options;
}

export function catalogRevision(bytes) {
	return `sha256-${createHash("sha256").update(bytes).digest("hex")}`;
}

export function buildGitHubCatalogIndex(publication) {
	if (!MODEL_CATALOG_REVISION_RE.test(publication.revision)) {
		throw new Error("Catalog publication is missing a revision");
	}
	return {
		schemaVersion: MODEL_CATALOG_SCHEMA_VERSION,
		defaultRevision: publication.revision,
		catalogs: [
			{
				minimumKnoloVersion: publication.minimumKnoloVersion || MINIMUM_KNOLO_VERSION,
				revision: publication.revision,
				sourceCommit: publication.sourceCommit,
				providerCount: publication.providerCount,
				modelCount: publication.modelCount,
				chatModelCount: publication.chatModelCount,
				imageModelCount: publication.imageModelCount,
				classifierModelCount: publication.classifierModelCount,
				totalModelCount: publication.totalModelCount,
				modelTypes: publication.modelTypes,
			},
		],
	};
}

export function readCatalogPublication(inputDir) {
	const allModelsPath = join(inputDir, "models.all.json");
	const allBytes = readFileSync(allModelsPath);
	const revision = catalogRevision(allBytes);
	const publicationPath = join(inputDir, "publication.json");
	let publication = {
		schemaVersion: MODEL_CATALOG_SCHEMA_VERSION,
		minimumKnoloVersion: MINIMUM_KNOLO_VERSION,
		revision,
	};
	try {
		publication = { ...publication, ...JSON.parse(readFileSync(publicationPath, "utf8")) };
	} catch (error) {
		if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
	}
	if (publication.revision !== revision) {
		throw new Error(`publication.json revision ${publication.revision} does not match models.all.json ${revision}`);
	}
	return {
		revision,
		allBytes,
		indexBytes: Buffer.from(`${JSON.stringify(buildGitHubCatalogIndex(publication), null, 2)}\n`),
		assetName: `${revision}.json`,
	};
}

async function github(method, url, { token, body, contentType } = {}) {
	const headers = {
		Accept: "application/vnd.github+json",
		Authorization: `Bearer ${token}`,
		"User-Agent": "knolo-model-catalog",
		"X-GitHub-Api-Version": "2022-11-28",
	};
	if (contentType) headers["Content-Type"] = contentType;
	const response = await fetch(url, {
		method,
		headers,
		body,
	});
	const text = await response.text();
	let parsed;
	try {
		parsed = text ? JSON.parse(text) : undefined;
	} catch {
		parsed = { message: text.slice(0, 200) };
	}
	return { status: response.status, body: parsed };
}

async function ensureRelease(repo, token) {
	const existing = await github("GET", `https://api.github.com/repos/${repo}/releases/tags/${RELEASE_TAG}`, { token });
	if (existing.status === 200) return existing.body;
	if (existing.status !== 404) {
		throw new Error(`Unable to read ${RELEASE_TAG} release: HTTP ${existing.status}`);
	}
	const created = await github("POST", `https://api.github.com/repos/${repo}/releases`, {
		token,
		contentType: "application/json",
		body: JSON.stringify({
			tag_name: RELEASE_TAG,
			name: "Model catalog",
			body: "Public model catalog snapshots for Nix builds and knolo.dev. This prerelease is not a Knolo Agent version.",
			draft: false,
			prerelease: true,
		}),
	});
	if (created.status !== 201) {
		throw new Error(`Unable to create ${RELEASE_TAG} release: HTTP ${created.status}`);
	}
	return created.body;
}

async function uploadAsset(repo, release, token, name, bytes, { replace }) {
	const assets = Array.isArray(release.assets) ? release.assets : [];
	const existing = assets.find((asset) => asset.name === name);
	if (existing && !replace) {
		console.log(`GitHub catalog asset ${name} is already published.`);
		return;
	}
	if (existing && replace) {
		const deleted = await github("DELETE", `https://api.github.com/repos/${repo}/releases/assets/${existing.id}`, { token });
		if (deleted.status !== 204) {
			throw new Error(`Unable to replace GitHub catalog asset ${name}: HTTP ${deleted.status}`);
		}
	}
	const uploaded = await github(
		"POST",
		`https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`,
		{
			token,
			contentType: "application/json",
			body: bytes,
		},
	);
	if (uploaded.status !== 201) {
		throw new Error(`Unable to upload GitHub catalog asset ${name}: HTTP ${uploaded.status}`);
	}
	console.log(`Published GitHub catalog asset ${name}`);
}

export async function publishGitHubCatalog(inputDir, { repo, token, dryRun = false } = {}) {
	const publication = readCatalogPublication(inputDir);
	if (dryRun) {
		console.log(`Validated GitHub catalog assets ${publication.assetName} and index.json`);
		return publication;
	}
	if (!token) throw new Error("GITHUB_TOKEN is required to publish GitHub catalog assets");
	const release = await ensureRelease(repo, token);
	if (release.prerelease !== true) {
		throw new Error(`${RELEASE_TAG} must stay a prerelease so GitHub latest remains the Knolo Agent version`);
	}
	await uploadAsset(repo, release, token, publication.assetName, publication.allBytes, { replace: false });
	const refreshed = await github("GET", `https://api.github.com/repos/${repo}/releases/tags/${RELEASE_TAG}`, { token });
	if (refreshed.status !== 200) {
		throw new Error(`Unable to refresh ${RELEASE_TAG} release: HTTP ${refreshed.status}`);
	}
	await uploadAsset(repo, refreshed.body, token, "index.json", publication.indexBytes, { replace: true });
	return publication;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const options = parseArgs(process.argv.slice(2));
	publishGitHubCatalog(resolve(options.input), {
		repo: options.repo,
		token: process.env.GITHUB_TOKEN?.trim(),
		dryRun: options.dryRun,
	}).catch((error) => {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	});
}
