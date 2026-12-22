import { ContextMenu as BaseContextMenu } from '@base-ui/react/context-menu';
export { ContextMenuTrigger as Trigger } from './context-menu.js';
export { Popup, Item, LinkItem, Group, GroupLabel, Separator } from '../menu/index.js';
export declare const Root: typeof BaseContextMenu.Root;
export declare const Portal: import("react").ForwardRefExoticComponent<Omit<import("@base-ui/react/context-menu").ContextMenuPortalProps, "ref"> & import("react").RefAttributes<HTMLDivElement>>;
export declare const Positioner: import("react").ForwardRefExoticComponent<import("@base-ui/react/context-menu").ContextMenuPositionerProps & import("react").RefAttributes<HTMLDivElement>>;
