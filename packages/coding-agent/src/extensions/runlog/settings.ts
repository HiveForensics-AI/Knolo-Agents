import type { Settings } from "../../core/settings-schema.ts";

export interface RunLogSettings {
	enabled: boolean;
	dir?: string;
	redactFields?: string[];
	strictRetrieval?: boolean;
}

export const RUNLOG_SETTINGS_DEFAULTS: RunLogSettings = {
	enabled: false,
	strictRetrieval: true,
};

export function readRunLogSettings(settings: Settings | undefined): RunLogSettings {
	const raw = settings?.runLog;
	if (!raw || typeof raw !== "object") return { ...RUNLOG_SETTINGS_DEFAULTS };
	return {
		enabled: raw.enabled === true,
		...(typeof raw.dir === "string" && raw.dir.trim() ? { dir: raw.dir } : {}),
		...(Array.isArray(raw.redactFields)
			? { redactFields: raw.redactFields.filter((item) => typeof item === "string") }
			: {}),
		strictRetrieval: raw.strictRetrieval !== false,
	};
}
