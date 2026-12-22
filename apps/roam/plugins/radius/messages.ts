// Texts for Global → Radius connection, machines, This device at Radius, tools, remote access and port forwarding.

import { formatNumber, formatTime } from "@knolo/roam/v1";
import { radiusPlugin } from "./plugin.ts";

// A module constant: `formatTime` keeps its formatter per language and options object.
/** A moment with its date: a last sighting, a code's end. */
const MOMENT: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

/** The plugin's texts, by key. */
export const messages = radiusPlugin.messages({
	en: {
		plugin: "Radius",
		connectionTitle: "Connection",
		radiusMachine: "Radius machine",
		tickManage: "Manage",
		tickEdit: "Edit",
		signedOutHint:
			"Sign this Knolo in to Radius to use Radius models, tools, machines and remote access. Radius bills your organization for usage.",
		signIn: "Sign in to Radius",
		signingIn: "Signing in to Radius…",
		signedInAs: "Signed in as",
		lastSignedInAs: "Last signed in as",
		sessionEnded: "Sign in to Radius again: your sign-in ended.",
		otherAccount: "The Radius account changed. Sign in again.",
		apiKey: "Sign in with your browser or a code; an API key can't be used here.",
		signInEnded: "That sign-in was already used or has ended. Sign in again.",
		otherGateway: "Radius changed for this Knolo. Sign in again.",
		signOut: "Sign out of Radius",
		signOutTitle: "Sign this Knolo out of Radius?",
		signOutHint:
			"Radius models, tools, machines and remote access stop until you sign in again. Model providers with their own sign-in keep working.",
		signOutConfirm: "Sign out",
		turnOnRemote: "Turn on remote access",
		remoteDeviceOpen: "On the other device, open this Knolo in Radius and sign in with Radius there.",
		remoteAddressLabel: "This Knolo in Radius",
		remoteAddressQr: "This Knolo in Radius as a QR code",
		profileLabel: "Radius",
		profileLinked: "Linked",
		profileAccount: "Account settings",
		openSettings: "Open Global → Radius connection",
		cancel: "Cancel",
		userIn: (user: string, organization: string) => `${user} (${organization})`,
		details: "Details",
		copied: "Copied",
		copy: "Copy",
		copyCommand: "Copy the command",
		ownerOnly: "Only an owner of this Knolo can sign it in to Radius.",
		ownerOnlyMachines:
			"Only an owner of this Knolo can add machines at Radius or change which of them show in Knolo.",
		notSignedIn: "This Knolo isn't signed in to Radius. An owner signs it in under Global → Radius connection.",
		accountFailed:
			"Your Radius account didn't let this Knolo in. Sign in to Radius again under Global → Radius connection.",
		unreachable: "Radius can't be reached from this machine. Check the network.",
		radiusFailed: "Radius couldn't do this now. The details say what it answered.",
		machines: "Your machines at Radius",
		syncSwitch: "Show my Radius machines in Knolo",
		syncHint:
			"Each machine shows in Knolo by itself and goes when it leaves Radius. One you delete in Knolo stays out until you add it back here.",
		modelsAndTools: "Models and tools",
		modelsSwitch: "Add Radius models to Knolo",
		modelsHint: "Adds a model provider that uses this Knolo's Radius sign-in.",
		ownerOnlyModels: "Only an owner of this Knolo can turn Radius models on or off.",
		modelsTitle: "Models",
		modelsSignedIn: "Signed in through Global → Radius connection",
		modelsSignedOut: "Global → Radius connection needs a sign-in",
		modelsSignIn: "Radius models use this Knolo's sign-in: sign in under Global → Radius connection.",
		modelsOff: "Radius's models are turned off for this Knolo.",
		accountPolicyApplying: "Device policy for this Knolo's Radius account is being applied. Try again in a moment.",
		/** Radius's models in Knolo while knolo-ai's Radius provider can't be read. */
		modelsUnlisted: "Radius's models can't be listed right now.",
		toolsSwitch: "Add Radius tools to Knolo",
		toolsHint: "Adds an MCP server named radius so agents can use Radius tools with this sign-in.",
		integrationHint:
			"Turning a switch off deletes the corresponding provider or server. Deleting it also turns its switch off.",
		ownerOnlyTools: "Only an owner of this Knolo can change whether Radius tools are in Knolo.",
		mcpSource: "this Knolo's Radius account",
		mcpSignedOut: "This Knolo isn't signed in to Radius. An owner signs it in under Global → Radius connection.",
		noMachines: "No machines at Radius yet.",
		listing: "Asking Radius for your machines…",
		online: "Online",
		offline: "Offline",
		unknown: "Unknown",
		lastSeen: (at: string) => `Last seen ${formatTime(at, MOMENT)}`,
		inKnolo: "In Knolo",
		deletedByHand: "Deleted in Knolo",
		notInKnolo: "Not in Knolo yet",
		addBack: "Add it back",
		addToKnolo: "Add to Knolo",
		addMachine: "Add a machine",
		addHint:
			"Run one of these commands on the machine you want to add. It installs the Radius agent (knolo-env), which connects the machine to Radius. It then shows in your machines here, and in Knolo by itself while the switch is on.",
		asking: "Asking Radius for a code…",
		expires: (at: string) => `The code works once, until ${formatTime(at, MOMENT)}.`,
		shell: "macOS and Linux",
		powershell: "Windows (PowerShell, experimental)",
		newCode: "New code",
		machine: "Machine",
		machineId: "Radius ID",
		copyMachineId: "Copy Radius ID",
		removeNamed: (name: string) => `Remove “${name}” from Radius?`,
		atRadius: "At Radius",
		gone: "Not listed at Radius any more",
		ready: "Ready",
		unavailable: "Unavailable",
		remove: "Remove from Radius",
		removeTitle: "Remove this machine from Radius?",
		removeHint:
			"Radius forgets the machine and disconnects its agent. No Knolo reaches it until it is added again. If machine sync is on, Knolo removes it here too.",
		removeConfirm: "Remove",
		removed: "Removed from Radius.",
		notListed: "This machine isn't one of yours at Radius now.",
		isThisDevice: "This machine is this device. It is in Knolo as This device.",
		// This device's own Radius agent (knolo-env).
		thisDevice: "This device",
		deviceSwitch: "Add this device to Radius",
		deviceHint:
			"Installs the Radius agent (knolo-env) on this device, so it is one of your machines at Radius and your other Knolos reach it. Turning this off removes it from Radius.",
		deviceSignedOut: "Sign this Knolo in to Radius under Global → Radius connection to add this device to Radius.",
		deviceStopped: "Not running",
		deviceByHand: "Installed by hand",
		deviceVersion: (version: string) => `knolo-env ${version}`,
		deviceOther: (gateway: string) =>
			`This device's Radius agent is connected to another Radius account or Radius (${gateway}). Replace it to use this Knolo's account.`,
		deviceOtherNamed: (name: string, gateway: string) =>
			`This device's Radius agent is connected as “${name}” to another Radius account or Radius (${gateway}). Replace it to use this Knolo's account.`,
		deviceReplace: "Replace it with this Knolo's account",
		deviceReplaceTitle: "Replace this device's Radius agent?",
		deviceReplaceHint:
			"Knolo removes the agent connected to the other account (from Radius too, where it can) and adds this device with this Knolo's account. Sessions other Knolos have on this device stop.",
		deviceReplaceConfirm: "Replace",
		deviceRemoveTitle: "Remove this device from Radius?",
		deviceRemoveHint:
			"Its Radius agent was installed by hand. Knolo removes this device from Radius and uninstalls the agent. Sessions other Knolos have on this device stop.",
		deviceRemoveConfirm: "Remove",
		deviceRevoked:
			"This device was removed at Radius. Its agent, installed by hand, is left as it is. Turn this on to add the device again, or uninstall the agent.",
		deviceUninstall: "Uninstall the agent from this device",
		deviceFailed: "Couldn't use this device's Radius agent (knolo-env). The details say what went wrong.",
		deviceChanged: "This device's Radius agent changed meanwhile. Look at it again, then try once more.",
		ownerOnlyDevice: "Only an owner of this Knolo can add this device to Radius or remove it there.",
		signedInAgain: "This Knolo signed in to Radius again meanwhile. Try again.",
		notAgent: "Only a session's agent working on this machine may connect to it.",
		staleTarget: "This connection to the machine is no longer valid. Ask for the machine again.",
		machineOffline:
			"The machine isn't connected to Radius. It is off or asleep, or its knolo-env agent isn't running. Start it, then try again.",
		machineRemoved: "The machine was removed from Radius. Enroll it again, or delete it in Knolo.",
		connectFailed: "Couldn't connect to the machine through Radius. The details say what went wrong.",
		remote: "Remote access",
		remoteSwitch: "Remote access",
		remoteHint: "Open this Knolo through Radius from any browser. People you share with can connect too.",
		statusLabel: "Status",
		remoteOff: "Off",
		remoteConnecting: "Connecting…",
		remoteOnline: "Online",
		remoteOffline: "Offline, trying again",
		remoteOpen: "Open in Radius",
		ownerOnlyRemote: "Only an owner of this Knolo can turn remote access on or off.",
		remoteName: "Name",
		remoteNameHint: "What Radius calls this Knolo. Leave it empty to use this device's name.",
		remoteNameSave: "Save",
		remoteNameLimit: (limit: number) => `Use at most ${formatNumber(limit)} characters for the name.`,
		ownerOnlyName: "Only an owner of this Knolo can change its name at Radius.",
		remoteFailed: "Radius refused this Knolo. The details say what it answered.",
		remoteNotEnabled:
			"Radius hasn't turned on remote access for this account yet. Ask your Radius administrator. This Knolo keeps trying meanwhile.",
		remoteTaken: "Another copy of this Knolo is online at Radius. This Knolo comes online once it leaves.",
		remoteRateLimited: "This Knolo tried to reach Radius too often. It tries again in a minute.",
		remoteLost: "This Knolo lost its connection to Radius. It tries again.",
		remoteSignIn: "Radius",
		// This device's port forwards, carried on the link.
		forwardsSignedOut:
			"This Knolo isn't signed in to Radius, so it can't forward ports. An owner signs it in under Global → Radius connection.",
		forwardsRemoteOff:
			"Remote access is off, so this device's ports can't be forwarded. An owner turns it on under Global → Radius connection.",
		noForward: "This port forward is gone.",
		tooManyForwards: (count: number) =>
			`This device has ${formatNumber(count)} port forwards already. Close one first.`,
		ownPort: (port: number) => `Port ${port} is this Knolo's own. It is never forwarded.`,
		forwardsFailed: "Couldn't reach the machine's port forwards. The details say what went wrong.",
		machineNoForwards:
			"This machine's Radius agent (knolo-env) is too old to forward ports. Update it on the machine.",
	},
});
