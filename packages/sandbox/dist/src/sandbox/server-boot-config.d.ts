import type { BootCommandMessage } from "./control-protocol.js";
export type SandboxFsConfig = {
    fuseMount: string;
    fuseBinds: string[];
};
export declare function normalizeSandboxFsConfig(message: BootCommandMessage): SandboxFsConfig;
export declare function isSameSandboxFsConfig(left: SandboxFsConfig, right: SandboxFsConfig): boolean;
/**
 * Maximum kernel cmdline length in `bytes` up to which the legacy
 * `sandboxfs.bind=` argument is still emitted.
 *
 * Linux truncates the cmdline at 2048 bytes on arm64/x86_64, and QEMU's x86
 * microvm machine appends `virtio_mmio.device=` entries on its own, so this
 * keeps some headroom.
 */
export declare const LEGACY_CMDLINE_BINDS_MAX_BYTES = 1536;
/**
 * Build the kernel cmdline for the guest.
 *
 * Current guests fetch the bind mount list from the host over the sandboxfs
 * RPC channel (`mounts` op), which has no size limit. For older guest images
 * the binds are also put on the cmdline (`sandboxfs.bind=`) as far as they fit
 * without being truncated, with sandbox's own mounts (e.g. the MITM CA, which
 * init needs early) first. Binds that are left out are still mounted later by
 * the host-side fallback in the VM.
 */
export declare function buildSandboxfsAppend(baseAppend: string, config: SandboxFsConfig): string;
/** Build the result of the sandboxfs `mounts` rpc op */
export declare function buildSandboxfsMountsResult(config: SandboxFsConfig): {
    mount: string;
    binds: string[];
};
