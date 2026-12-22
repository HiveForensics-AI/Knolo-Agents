// The machine picker's probe's own machine kind (test code): `roam-test-machines-probe.box`, implementing
// `knolo.environments.machine`, so `useMachines` has machines of several names to answer.

import { obj } from "@knolo/roam/v1";
import { MachineV1 } from "@knolo/roam/v1/environments";
import { machinesProbePlugin } from "./plugin.ts";

/** A box: a machine kind of the probe plugin. */
export const ProbeBox = machinesProbePlugin.thing("box", {
	make: { atLeast: "editor", for: "people" },
	implements: MachineV1,
	version: 1,
	ticks: {},
	input: obj({}),
});
