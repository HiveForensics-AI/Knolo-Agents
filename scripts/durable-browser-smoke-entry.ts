import * as durable from "@knolo/durable";
import * as environment from "@knolo/durable/env";
import * as jsonl from "@knolo/durable/storage/jsonl";
import * as sqlite from "@knolo/durable/storage/sqlite";

// Keep runtime-neutral public entry points live so the browser smoke build
// catches accidental imports of Node-only adapters or built-ins.
console.log(Object.keys(durable), Object.keys(environment), Object.keys(jsonl), Object.keys(sqlite));
