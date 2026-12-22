// A stand-in Radius for the Radius machines' tests (as p2's `radius-fixture.ts` and `radius-machine.ts`, in one): an
// HTTP server on a loopback port answering Radius's sign-in side (`test/radius-stand-in.ts`, every access token it
// grants the one bearer, so a Knolo connects to it through the real plugin), the owner's API (list the machines of kind
// `env`, mint an enrollment code with its install commands, remove a machine; list the Knolos, of kind `knolo`, and mint a
// grant that opens one of the owner's or one shared with them, in its organization; every `/v1/knolo/` request a 404 of
// the feature gate while a case turns the person's Knolo off, but for the listing and grants of the Knolos shared with them,
// as Radius answers a person with shared Knolos alone) for that bearer, and each owner's client channel (`/v1/servers/<id>/connect`, `knolo-server.client.v2`) of an
// online machine with a real `knolo-env serve` of this machine's daemon (or, for a machine a case gave one, a scripted
// agent with forwards: `knolo-env-agent.ts`), after the head `{ type: "knolo-env", token }`, as a machine running
// `knolo-env agent` serves it. A refused channel answers as Radius
// does: 401 for another bearer, 404 for a machine it doesn't list, 503 for one offline; every refusal's body echoes the
// request's Authorization (as a careless gateway might), and the bearer is a sentinel, so a case finds it wherever it
// leaks. A listing can be broken or down, the bearer refused, and open channels dropped. What the cases check is kept:
// the heads it saw, the channels open, the enrollments, listings and grants asked for. Its `/v1/config` lists the organization's
// models (`models`, `radius-chat` until a case changes them) at its own base URL; it can be down or held.

import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { uuidv7 } from "@knolo/roam/v1";
import { knoloEnvDaemons } from "@knolo/roam/v1/server";
import { WebSocketServer } from "ws";
import { ORGANIZATION, oauthStandIn, type StandInOAuth } from "../../../test/radius-stand-in.ts";
import { type ScriptedAgent, serveAgent } from "./knolo-env-agent.ts";

/** Why the channel cases can't run here: no knolo-env daemon for this machine; `false`: they run. */
export const DAEMON_SKIP: string | false =
	knoloEnvDaemons().local === undefined
		? "no knolo-env daemon for this machine (npm run build:daemon in packages/env, or KNOLO_ROAM_KNOLO_ENV_DAEMONS)"
		: false;

export { ORGANIZATION };

/** The bearer the stand-in takes: a sentinel a case looks for wherever it must never show. */
export const BEARER = "sentinel-bearer-7f3a9c";

/** A machine at the stand-in; with `agent`, a scripted agent serves its channels instead of a real daemon. */
export type StandInMachine = {
	serverId: string;
	name: string;
	status: "online" | "offline";
	agent?: ScriptedAgent;
};

/**
 * A Knolo at the stand-in (`kind: "knolo"`): the owner's, or another person's shared with them (`shared`); `bridge` as Radius
 * says it, only while it is online.
 */
export type StandInKnolo = {
	serverId: string;
	name?: string;
	status: "online" | "offline" | "unknown";
	shared?: true;
	bridge?: "knolo-host";
	/** Its organization, the stand-in's own unless given, and that organization's name ("Org" unless given). */
	organization?: string;
	organizationName?: string;
};

/** A chat model as the gateway's `/v1/config` lists it. */
export type GatewayModel = {
	id: string;
	name: string;
	reasoning: boolean;
	input: ("text" | "image")[];
	cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
	contextWindow: number;
	maxTokens: number;
};

/** A chat model of the organization named `id`. */
export function gatewayModel(id: string): GatewayModel {
	return {
		id,
		name: id,
		reasoning: false,
		input: ["text"],
		cost: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 },
		contextWindow: 100_000,
		maxTokens: 8_000,
	};
}

/** An image model of the organization, as `/v1/config` lists it (knolo-ai's `RadiusGatewayImageModel`). */
export type GatewayImageModel = {
	id: string;
	name: string;
	input: ("text" | "image")[];
	output: ("text" | "image")[];
	cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
};

/** A classifier model of the organization, as `/v1/config` lists it (knolo-ai's `RadiusGatewayClassifierModel`). */
export type GatewayClassifierModel = {
	id: string;
	name: string;
	input: ("text" | "image")[];
	cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
	contextWindow: number;
};

/** The stand-in: its gateway, its machines (change them freely), what it saw, and its end. */
export type StandInRadius = {
	readonly gateway: string;
	/** The sign-in side. */
	readonly oauth: StandInOAuth;
	readonly machines: StandInMachine[];
	/** The Knolos it lists (change them freely). */
	readonly knolos: StandInKnolo[];
	/** Whether Knolo is on for the person (Radius's feature `pi_shell`); off, every `/v1/knolo/` request is a 404 of its gate. */
	knoloShell: boolean;
	/** The grants asked for, in order: the Knolo's organization, server id and path. */
	readonly opens: { organization: string; server: string; path: string | null }[];
	/** The models `/v1/config` lists now (change them freely). */
	models: GatewayModel[];
	/** The image models (`images`) and classifier models (`decision`) `/v1/config` lists now: none at first. */
	typed: { images: GatewayImageModel[]; decision: GatewayClassifierModel[] };
	/** The base URL `/v1/config` gives the models. */
	readonly baseUrl: string;
	/** Whether `/v1/config` fails (500, its body echoing the request's Authorization, as a careless gateway might). */
	configDown: boolean;
	/** How many `/v1/config` requests came. */
	configs(): number;
	/** Holds the next `/v1/config` answer (made when it is asked) until the function answered is called. */
	holdConfig(): () => void;
	/** The heads the channels sent, in order. */
	readonly heads: unknown[];
	/** The enrollments asked for (their bodies). */
	readonly enrollments: unknown[];
	/** The channels open now. */
	open(): number;
	/** Answers the next listing with `body` instead (wire input a test breaks). */
	breakListing(body: unknown): void;
	/**
	 * Holds the next listing's answer (made when it is asked) until the function answered is called: a listing still
	 * out while the Knolo signs in again.
	 */
	holdListing(): () => void;
	/**
	 * Whether every listing, of machines and of Knolos, fails (500, its body echoing the request's Authorization, as a
	 * careless gateway might).
	 */
	listingDown: boolean;
	/** Whether Radius refuses the bearer (401 for every request and channel), as for a bearer it revoked. */
	refusing: boolean;
	/** How many listings were asked for. */
	listings(): number;
	/** Ends every open channel, as Radius does when a machine's agent drops. */
	drop(): void;
	/** Adds an online machine named `name` (served by `agent` when given): its server id. */
	add(name: string, status?: "online" | "offline", agent?: ScriptedAgent): string;
	close(): Promise<void>;
};

/** Starts the stand-in. */
export async function startRadius(): Promise<StandInRadius> {
	const machines: StandInMachine[] = [];
	const knolos: StandInKnolo[] = [];
	const opens: StandInRadius["opens"] = [];
	const heads: unknown[] = [];
	const enrollments: unknown[] = [];
	const children = new Set<ChildProcessWithoutNullStreams>();
	let broken: { body: unknown } | undefined;
	let held: PromiseWithResolvers<void> | undefined;
	let heldConfig: PromiseWithResolvers<void> | undefined;
	let configs = 0;
	let open = 0;
	let listings = 0;
	let gateway = "";
	const oauth = oauthStandIn(() => gateway, BEARER);
	const server: Server = createServer((request, response) => {
		let body = "";
		request.on("data", (chunk: Buffer) => {
			body += chunk.toString("utf8");
		});
		request.on("end", () => {
			if (!oauth.handle(request, body, response)) api(request, body, response);
		});
	});
	const sockets = new WebSocketServer({ noServer: true, handleProtocols: (protocols) => [...protocols][0] ?? false });
	const api = (request: IncomingMessage, body: string, response: ServerResponse) => {
		const echo = `you sent: ${request.headers.authorization ?? ""}`;
		if (stand.refusing || request.headers.authorization !== `Bearer ${BEARER}`) {
			return answer(response, 401, { error: echo });
		}
		const url = new URL(request.url ?? "/", "http://radius");
		if (request.method === "GET" && url.pathname === "/v1/config") {
			configs++;
			if (stand.configDown) return answer(response, 500, { error: echo });
			const config = { baseUrl: stand.baseUrl, models: stand.models, ...stand.typed };
			const hold = heldConfig;
			heldConfig = undefined;
			if (hold === undefined) return answer(response, 200, config);
			void hold.promise.then(() => answer(response, 200, config));
			return;
		}
		const gated = { ok: false, error: "pi_shell_not_enabled" };
		if (
			request.method === "GET" &&
			url.pathname === "/v1/knolo/servers" &&
			url.searchParams.get("kind") === "knolo"
		) {
			// Without Knolo of their own a person is listed the Knolos shared with them alone, gated while there are none.
			const listed = stand.knoloShell ? knolos : knolos.filter((knolo) => knolo.shared === true);
			if (listed.length === 0 && !stand.knoloShell) return answer(response, 404, gated);
			listings++;
			if (stand.listingDown) return answer(response, 500, { error: echo });
			if (broken !== undefined) {
				const instead = broken.body;
				broken = undefined;
				return answer(response, 200, instead);
			}
			return answer(response, 200, {
				servers: listed.map(({ organization = ORGANIZATION, organizationName = "Org", ...knolo }) => ({
					...knolo,
					kind: "knolo",
					organization: { id: organization, name: organizationName, slug: null },
					connectedAt: null,
					lastSeenAt: "2026-12-01T10:00:00Z",
					activeClients: null,
				})),
			});
		}
		const grant = /^\/v1\/knolo\/servers\/([^/]+)\/([^/]+)\/open$/.exec(url.pathname);
		if (request.method === "POST" && grant !== null) {
			const [, organization = "", server = ""] = grant.map(decodeURIComponent);
			const path = url.searchParams.get("path");
			opens.push({ organization, server, path });
			// The owner's own Knolo with Knolo on for them, or one shared with them, in its organization; any other not found.
			const granted = knolos.some(
				(knolo) =>
					knolo.serverId === server &&
					(knolo.organization ?? ORGANIZATION) === organization &&
					(knolo.shared === true || stand.knoloShell),
			);
			if (!granted) return answer(response, 404, { ok: false, error: "not_found" });
			return answer(response, 200, { url: `${gateway}/__grant?token=grant-${opens.length}&path=${path ?? "/"}` });
		}
		if (url.pathname.startsWith("/v1/knolo/") && !stand.knoloShell) return answer(response, 404, gated);
		if (request.method === "GET" && url.pathname === "/v1/knolo/servers" && url.searchParams.get("kind") === "env") {
			listings++;
			if (stand.listingDown) return answer(response, 500, { error: echo });
			if (broken !== undefined) {
				const instead = broken.body;
				broken = undefined;
				return answer(response, 200, instead);
			}
			const listed = {
				servers: machines.map((machine) => ({
					serverId: machine.serverId,
					kind: "env",
					name: machine.name,
					organization: { id: ORGANIZATION, name: "Org" },
					status: machine.status,
					lastSeenAt: "2026-12-01T10:00:00Z",
				})),
			};
			const hold = held;
			held = undefined;
			if (hold === undefined) return answer(response, 200, listed);
			void hold.promise.then(() => answer(response, 200, listed));
			return;
		}
		if (request.method === "POST" && url.pathname === "/v1/knolo/servers/enrollments") {
			enrollments.push(JSON.parse(body));
			const code = `code-${enrollments.length}`;
			return answer(response, 201, {
				code,
				expires_at: "2026-12-01T11:00:00Z",
				gateway,
				install: {
					sh: `curl -fsSL ${gateway}/install.sh | sh -s -- ${code}`,
					ps1: `iwr ${gateway}/install.ps1 | iex # ${code}`,
				},
			});
		}
		const removal = /^\/v1\/knolo\/servers\/([^/]+)\/([^/]+)$/.exec(url.pathname);
		if (request.method === "DELETE" && removal !== null && removal[1] === ORGANIZATION) {
			const at = machines.findIndex((machine) => machine.serverId === removal[2]);
			if (at < 0) return answer(response, 404, { error: "not_found" });
			machines.splice(at, 1);
			return answer(response, 204, undefined);
		}
		return answer(response, 404, { error: "not_found" });
	};
	server.on("upgrade", (request, socket, head) => {
		// Every refusal echoes the request's Authorization, as a careless gateway might.
		const refuse = (status: number, why: string) => {
			const text = `${why}; you sent: ${request.headers.authorization ?? ""}`;
			socket.end(
				`HTTP/1.1 ${status} Refused\r\ncontent-type: text/plain\r\ncontent-length: ${Buffer.byteLength(text)}\r\n\r\n${text}`,
			);
		};
		const match = /^\/v1\/servers\/([^/?]+)\/connect$/.exec(new URL(request.url ?? "/", "http://radius").pathname);
		if (stand.refusing || request.headers.authorization !== `Bearer ${BEARER}`) return refuse(401, "invalid_token");
		if (request.headers["sec-websocket-protocol"] !== "knolo-server.client.v2") return refuse(400, "subprotocol");
		const machine = machines.find((one) => one.serverId === match?.[1]);
		if (machine === undefined) return refuse(404, "server not found");
		if (machine.status !== "online") return refuse(503, "server offline");
		sockets.handleUpgrade(request, socket, head, (channel) => {
			open++;
			let child: ChildProcessWithoutNullStreams | undefined;
			let scripted: ((data: Buffer) => void) | undefined;
			channel.on("message", (data: Buffer, binary) => {
				if (scripted !== undefined) {
					scripted(data);
					return;
				}
				if (child !== undefined) {
					if (binary) child.stdin.write(data);
					else channel.close(1008);
					return;
				}
				const parsed = JSON.parse(data.toString("utf8")) as { type?: string; token?: string };
				heads.push(parsed);
				if (binary || parsed.type !== "knolo-env" || !/^[0-9a-f]{1,64}$/.test(parsed.token ?? "")) {
					channel.close(1008);
					return;
				}
				if (machine.agent !== undefined) {
					scripted = serveAgent(machine.agent, parsed.token!, (bytes) => channel.send(bytes, { binary: true }));
					return;
				}
				child = spawn(knoloEnvDaemons().local!, ["serve", "--token", parsed.token!], { stdio: "pipe" });
				children.add(child);
				child.stdout.on("data", (chunk: Buffer) => channel.send(chunk, { binary: true }));
				child.on("exit", () => {
					children.delete(child!);
					channel.close(1000);
				});
			});
			channel.on("close", () => {
				open--;
				child?.stdin.end();
				child?.kill();
			});
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	gateway = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const stand: StandInRadius = {
		gateway,
		oauth,
		machines,
		knolos,
		knoloShell: true,
		opens,
		models: [gatewayModel("radius-chat")],
		typed: { images: [], decision: [] },
		baseUrl: `${gateway}/v1`,
		configDown: false,
		configs: () => configs,
		holdConfig: () => {
			const hold = Promise.withResolvers<void>();
			heldConfig = hold;
			return () => hold.resolve();
		},
		heads,
		enrollments,
		open: () => open,
		breakListing: (body) => {
			broken = { body };
		},
		holdListing: () => {
			const hold = Promise.withResolvers<void>();
			held = hold;
			return () => hold.resolve();
		},
		listingDown: false,
		refusing: false,
		listings: () => listings,
		drop: () => {
			for (const client of sockets.clients) client.terminate();
		},
		add: (name, status = "online", agent) => {
			const serverId = uuidv7();
			machines.push({ serverId, name, status, ...(agent === undefined ? {} : { agent }) });
			return serverId;
		},
		close: async () => {
			for (const child of children) child.kill();
			for (const client of sockets.clients) client.terminate();
			server.closeAllConnections();
			await new Promise<void>((resolve) => server.close(() => resolve()));
		},
	};
	return stand;
}

/** Answers `response` with `status` and `body` as JSON (`undefined`: no body). */
function answer(response: ServerResponse, status: number, body: unknown): void {
	if (body === undefined) response.writeHead(status).end();
	else response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}
