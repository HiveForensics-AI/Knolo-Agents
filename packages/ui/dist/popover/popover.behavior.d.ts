import type { Behavior } from '../utils/enhance.js';
/** Event that closes an open static popover when dispatched on its positioner. */
export declare const popoverCloseEvent = "knolo:popover-close";
/**
 * Opens, places, and closes a server-rendered `Popover.StaticPositioner` without React. Without
 * the behavior, it is a native `popover="auto"`, centered in the window. Dispatch
 * `popoverCloseEvent` on the positioner to close it.
 */
export declare function createPopover(positioner: HTMLElement): Behavior;
