export async function loadRunLog(): Promise<typeof import("@knolo/runlog")> {
	try {
		return await import("@knolo/runlog");
	} catch (error) {
		throw new Error(
			"Run log recording requires @knolo/runlog. Prepare it with node scripts/prepare-staging-runlog.mjs.",
			{ cause: error },
		);
	}
}
