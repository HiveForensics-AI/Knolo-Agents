/**
 * Minimal TLS ClientHello SNI extraction for the MITM path.
 *
 * Used when the host runtime cannot select a server certificate through
 * `tls.TLSSocket`'s `SNICallback` (Bun does not invoke it). Parsing is strictly
 * bounds-checked and only reads the first handshake record.
 */
/** max buffered guest bytes before giving up on SNI pre-parsing in `bytes` */
export declare const MAX_CLIENT_HELLO_PREPARSE_BYTES: number;
/**
 * Extract the SNI host name from the start of a guest TLS stream.
 *
 * Returns `undefined` when more bytes are needed, `null` when the data is not a
 * ClientHello or carries no usable host name, or the host name.
 */
export declare function parseClientHelloSni(buf: Buffer): string | null | undefined;
