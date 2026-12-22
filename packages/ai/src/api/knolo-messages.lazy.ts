import type { ProviderStreams } from "../types.ts";
import { lazyApi } from "./lazy.ts";

export const knoloMessagesApi = (): ProviderStreams => lazyApi(() => import("./knolo-messages.ts"));
