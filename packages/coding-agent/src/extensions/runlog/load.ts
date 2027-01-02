const bundledWriter = new URL("../../vendor/runlog/index.js", import.meta.url);

export async function loadRunLog(): Promise<typeof import("@knolo/runlog")> {
	try {
		return await import("@knolo/runlog");
	} catch (packageError) {
		try {
			return (await import(bundledWriter.href)) as typeof import("@knolo/runlog");
		} catch (bundledError) {
			throw new Error("Run log recording requires the run-log writer.", {
				cause: bundledError ?? packageError,
			});
		}
	}
}
