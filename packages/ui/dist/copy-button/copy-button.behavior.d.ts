import type { Behavior } from '../utils/enhance.js';
/**
 * Makes a server-rendered `CopyButton` copy without React: its `data-knolo-copy-value`, or the
 * absolute URL of its `data-knolo-copy-link`. It sets `data-copy-state`, announces
 * `data-knolo-copied-label` or `data-knolo-error-label`, and shows that label in an existing
 * `title`. Once React hydrates the button, the `data-knolo-*` attributes go and it stands down.
 */
export declare function createCopyButton(button: HTMLElement): Behavior;
