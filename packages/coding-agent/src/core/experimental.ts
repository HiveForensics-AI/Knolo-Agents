export function areExperimentalFeaturesEnabled(): boolean {
	return process.env.KNOLO_EXPERIMENTAL === "1";
}
