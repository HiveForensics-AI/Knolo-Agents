// Knolo Roam's API v1 for web facets (`@knolo/roam/v1/web`, target §18-§21): what a plugin's pages use, one
// instance per page. What only the base's component implementations and the page host use is `/v1/web/kit`. Browser
// only.

/// <reference path="./web/css.d.ts" />

import { type ConnectionState, defineRegistry } from "@knolo/chord";
import type { FunctionComponent } from "react";
import { type Plugin, plugin as sharedPlugin } from "./index.ts";
import { type ComponentToken, defineComponent } from "./web/component-tokens.ts";
import {
	definePageSlot,
	type PageSlot,
	type PageSlotOptions,
	type SlotStorage,
	type SlotValue,
	type StoredSlotValue,
} from "./web/page-slot.ts";

// The shapes of a conversation as Durable and knolo-ai give them, for views of a transcript (types only: nothing loads).
// knolo-ai's `ToolCall` is left out: target-api.md §18 gives that name to a tool card's call.
export type { AssistantMessage } from "@knolo/ai";
// Chord's React bindings a page uses beside Knolo Roam's holds: the host, member watches and events, registries, messages.
// Chord's `useHold`, `useLive`, `useRefState` and `usePageState` are not the page's: a page holds through `useHeld`
// (a `Hold`), and keeps state across a plugin reload in a page slot (`pageSlot`).
export { useEvents, useHost, useMessages, useRegistry, useWatch } from "@knolo/chord/react";
export type { ConversationView, EntryRecord, LiveState } from "@knolo/durable";
// Durable's client-side transcript (run time: a page facet can't import Durable): what a page holds of a conversation,
// every view merged into it and earlier pages and gaps loaded through it (the transcript plugin's rows read its items).
export { ConversationTranscript, type EntryLoader, type TranscriptItem } from "@knolo/durable";
// The icons Knolo Roam offers web facets, by name: Knolo UI's whole set would weigh 695 KB gzipped in every page, so a
// plugin imports icons from here (one outside the set fails its type check) and a new one is an API addition.
export { AddIcon } from "@knolo/icons/add";
export { AppsIcon } from "@knolo/icons/apps";
export { ArchiveIcon } from "@knolo/icons/archive";
export { ArrowBackIcon } from "@knolo/icons/arrow-back";
export { ArrowDownwardIcon } from "@knolo/icons/arrow-downward";
export { ArrowUpwardIcon } from "@knolo/icons/arrow-upward";
export { AutoAwesomeIcon } from "@knolo/icons/auto-awesome";
export { BoltIcon } from "@knolo/icons/bolt";
export { BuildIcon } from "@knolo/icons/build";
export { CalendarMonthIcon } from "@knolo/icons/calendar-month";
export { CallSplitIcon } from "@knolo/icons/call-split";
export { ChatBubbleIcon } from "@knolo/icons/chat-bubble";
export { CheckIcon } from "@knolo/icons/check";
export { ChevronLeftIcon } from "@knolo/icons/chevron-left";
export { ChevronRightIcon } from "@knolo/icons/chevron-right";
export { CloseIcon } from "@knolo/icons/close";
export { CloseSmallIcon } from "@knolo/icons/close-small";
export { CloudIcon } from "@knolo/icons/cloud";
export { CloudOffIcon } from "@knolo/icons/cloud-off";
export { CloudSyncIcon } from "@knolo/icons/cloud-sync";
export { CodeIcon } from "@knolo/icons/code";
export { CompressIcon } from "@knolo/icons/compress";
export { ComputerIcon } from "@knolo/icons/computer";
export { DataObjectIcon } from "@knolo/icons/data-object";
export { DeleteIcon } from "@knolo/icons/delete";
export { DescriptionIcon } from "@knolo/icons/description";
export { DockToRightIcon } from "@knolo/icons/dock-to-right";
export { DownloadIcon } from "@knolo/icons/download";
export { DraftIcon } from "@knolo/icons/draft";
export { DrawIcon } from "@knolo/icons/draw";
export { EditIcon } from "@knolo/icons/edit";
export { EditSquareIcon } from "@knolo/icons/edit-square";
export { ErrorIcon } from "@knolo/icons/error";
export { ExpandLessIcon } from "@knolo/icons/expand-less";
export { ExpandMoreIcon } from "@knolo/icons/expand-more";
export { FolderIcon } from "@knolo/icons/folder";
export { FolderOpenIcon } from "@knolo/icons/folder-open";
export { ForumIcon } from "@knolo/icons/forum";
export { GroupIcon } from "@knolo/icons/group";
export { HistoryIcon } from "@knolo/icons/history";
export { HomeIcon } from "@knolo/icons/home";
export { HowToVoteIcon } from "@knolo/icons/how-to-vote";
export { ImageIcon } from "@knolo/icons/image";
export { InboxIcon } from "@knolo/icons/inbox";
export { InfoIcon } from "@knolo/icons/info";
export { InkEraserIcon } from "@knolo/icons/ink-eraser";
export { KeepIcon } from "@knolo/icons/keep";
export { KeepOffIcon } from "@knolo/icons/keep-off";
export { KeyIcon } from "@knolo/icons/key";
export { KeyboardIcon } from "@knolo/icons/keyboard";
export { KeyboardArrowDownIcon } from "@knolo/icons/keyboard-arrow-down";
export { KeyboardCommandKeyIcon } from "@knolo/icons/keyboard-command-key";
export { LanIcon } from "@knolo/icons/lan";
export { LayersIcon } from "@knolo/icons/layers";
export { LinkIcon } from "@knolo/icons/link";
export { LockIcon } from "@knolo/icons/lock";
export { LogoutIcon } from "@knolo/icons/logout";
export { MemoryIcon } from "@knolo/icons/memory";
export { MenuIcon } from "@knolo/icons/menu";
export { MenuBookIcon } from "@knolo/icons/menu-book";
export { MonitoringIcon } from "@knolo/icons/monitoring";
export { MoreHorizIcon } from "@knolo/icons/more-horiz";
export { MoveUpIcon } from "@knolo/icons/move-up";
export { NeurologyIcon } from "@knolo/icons/neurology";
export { OpenInFullIcon } from "@knolo/icons/open-in-full";
export { OpenInNewIcon } from "@knolo/icons/open-in-new";
export { PersonIcon } from "@knolo/icons/person";
export { PersonAddIcon } from "@knolo/icons/person-add";
export { PersonRemoveIcon } from "@knolo/icons/person-remove";
export { PlugConnectIcon } from "@knolo/icons/plug-connect";
export { PolicyIcon } from "@knolo/icons/policy";
export { PublicIcon } from "@knolo/icons/public";
export { PublishedWithChangesIcon } from "@knolo/icons/published-with-changes";
export { RedoIcon } from "@knolo/icons/redo";
export { RefreshIcon } from "@knolo/icons/refresh";
export { ReplyIcon } from "@knolo/icons/reply";
export { RestartAltIcon } from "@knolo/icons/restart-alt";
export { SearchIcon } from "@knolo/icons/search";
export { SettingsIcon } from "@knolo/icons/settings";
export { SettingsEthernetIcon } from "@knolo/icons/settings-ethernet";
export { ShapesIcon } from "@knolo/icons/shapes";
export { SmartToyIcon } from "@knolo/icons/smart-toy";
export { StepsIcon } from "@knolo/icons/steps";
export { StopCircleIcon } from "@knolo/icons/stop-circle";
export { SubdirectoryArrowRightIcon } from "@knolo/icons/subdirectory-arrow-right";
export { TaskAltIcon } from "@knolo/icons/task-alt";
export { TerminalIcon } from "@knolo/icons/terminal";
export { TitleIcon } from "@knolo/icons/title";
export { UnarchiveIcon } from "@knolo/icons/unarchive";
export { UndoIcon } from "@knolo/icons/undo";
export { UploadFileIcon } from "@knolo/icons/upload-file";
export { ViewAgendaIcon } from "@knolo/icons/view-agenda";
export { ViewColumn2Icon } from "@knolo/icons/view-column-2";
export { VisibilityIcon } from "@knolo/icons/visibility";
export { VisibilityOffIcon } from "@knolo/icons/visibility-off";
export { WarningIcon } from "@knolo/icons/warning";
// React DOM's portal, for a component that renders into an element elsewhere on the page (a title bar item's container): the
// page's one React DOM, which a web facet also imports as the host package `react-dom`.
export { createPortal } from "react-dom";
// The things layer on the page: what a plugin drawing its own pages uses (its registrations, the components and rows it
// places, the holds and lists, links and moves).
export {
	ActionRow,
	AddThing,
	AppCannotShow,
	type AppProps,
	Apps,
	appView,
	ChoiceRow,
	ConfirmPopover,
	ConfirmSheet,
	type Destination,
	ErrorLine,
	type GroupViewProps,
	groupView,
	HereRows,
	HostedView,
	InputRow,
	Invite,
	interfaceHeading,
	type KnoloSetting,
	KnoloSettings,
	type Links,
	MakeElsewhere,
	type MakeProps,
	type MakeState,
	ManageDialog,
	MoveDialog,
	type MoveOfferArgs,
	type MoveOption,
	messageOf,
	moveOption,
	type Names,
	NotAvailable,
	type OverriddenStart,
	type PagedHold,
	PageView,
	PersonDetails,
	type PersonViewProps,
	PickerShell,
	PickRow,
	PrivateChoice,
	pageHold,
	personView,
	Recommended,
	type RegisteredApp,
	type RegisteredApps,
	RowHeading,
	RowList,
	RowNote,
	RowSheet,
	SearchField,
	Settings,
	type SettingsManage,
	type SettingsTarget,
	Share,
	SheetFrame,
	SwitchRow,
	TextRow,
	ThingPart,
	type ThingSettingsProps,
	type ThingViewProps,
	TitleRow,
	thingPage,
	useArchived,
	useErrorText,
	useHostedRoute,
	useKindIcon,
	useLinks,
	useLocate,
	useMakeIn,
	useMakeState,
	useManagedThings,
	useMe,
	useMessageText,
	useNames,
	useOverriddenStart,
	usePageView,
	usePeople,
	usePublicHref,
	useRolePlaces,
	useSelection,
	useThing,
	useThings,
	useWorkspace,
	ValueRow,
	type ViewHost,
	ViewHostProvider,
	type WholeHold,
	type WorkspaceViewProps,
	workspacePage,
	workspaceView,
} from "../../things/contract.web.ts";
export {
	type GroupedRows,
	groupRows,
	type KindGrouping,
	kindGrouping,
	useKindGrouping,
} from "../../things/kind-groups.ts";
export { preHoldLocate, type TargetNamesAnswer, useTargetNames } from "../../things/lists-page.ts";
export { locatedThing } from "../../things/locate.ts";
export { inEffectOf, overrideStateOf } from "../../things/override-state.ts";
export { usePerson } from "../../things/people-page.ts";
export { CheckRow } from "../../things/row-tokens.ts";
// Other languages' titles and descriptions of plugins, which a translation plugin contributes.
export { PluginTexts, type PluginTextsEntry } from "../../things/shown-plugins.ts";
export type { InterfaceHeading } from "../../things/thing-page.ts";
export { type LockedFields, useFilePolicy, useLockedFields } from "../../things/use-file-policy.ts";
export type { Access, Held, Owned, PlainAccess, Read, ReadData, ValueOf } from "./web/access.ts";
export { type Action, type Result, useAction } from "./web/action.ts";
export { type CodeColors, type ShownLines, useCodeColors, useWarmCodeColors } from "./web/code-colors.ts";
export { codeLanguage } from "./web/code-language.ts";
export { CodeLines, CodeText } from "./web/code-lines.ts";
export { type CollabText, useCollabText } from "./web/collab-text.ts";
export { useCommandKeys, useCommandTakes, useKeyMatch } from "./web/command-hooks.ts";
export { CommandScope, useCommand, usePageCommands } from "./web/command-scope.ts";
export { type Command, type CommandResult, command, type KeyBinding, type KeyPlatform } from "./web/commands.ts";
export { Components, componentOf, useComponent } from "./web/component-tokens.ts";
export { type Hold, type PreHold, useHeld, useHeldEach, usePreHold } from "./web/held.ts";
// The Knolo mark, the pixel π: Home in the corner button's menu and the apps sheet, and the coding app's start.
export { KnoloMark } from "./web/knolo-mark.ts";
export { LinkBase, useLinkHref } from "./web/links.ts";
export { namedContext } from "./web/named.ts";
export { ContextMenu, Menu, Popover, type PopupRootProps } from "./web/overlay-wrappers.ts";
export {
	type PageSlot,
	type PageSlotOptions,
	type SlotHandle,
	type SlotStorage,
	type SlotValue,
	type StoredSlotValue,
	slotOf,
	usePageSlot,
} from "./web/page-slot.ts";
export { type Popup, usePopup } from "./web/popup.ts";
export {
	homePath,
	navigate,
	type OnPiece,
	type RouteShape,
	redirect,
	replaceAddress,
	type Target,
	useScreenId,
	type ViewRoute,
} from "./web/route.ts";
export { Sentence, type SentencePart, type SentenceProps, sentenceParts, slot } from "./web/sentence.ts";
export { type Sheet, useSheet } from "./web/sheet.ts";
export { TextEditor, type TextEditorProps } from "./web/text-editor.ts";
export { useNarrowViewport } from "./web/viewport.ts";

/** The page's connection to its server, as the base follows it: connecting, connected, or waiting to retry. */
export const PageConnection = defineRegistry<ConnectionState, ConnectionState>("knolo.page-connection", { version: 1 });

/**
 * `/v1`'s `plugin(name)` with `component(short)`, a component token named `<plugin>.<short>` (target §18; a token is a
 * React component, and `/v1` holds no React): what a plugin's `contract.web.ts` declares its components with.
 */
export function plugin<const P extends string>(name: P): WebPlugin<P> {
	const made = sharedPlugin(name);
	return {
		...made,
		component: <Props extends object>(short: string) => defineComponent<Props>(made.id(short)),
		sidePart: <V>(short: string): SidePartToken<V> => ({ part: made.id(short) }),
		pageSlot: <T extends SlotValue>(short: string, options: PageSlotOptions<T>) =>
			definePageSlot(made.id(short), options),
	};
}

/**
 * A side entry's token, declared once in its plugin's `contract.web.ts` (`filesWeb.sidePart<FilesSpot | undefined>
 * ("pane")`): its `part`, `<plugin>.<short>` (the address carries it), and by type the value its piece holds, which
 * the transcript plugin's `sidePart` registers the entry with and its `useSessionSide().open` opens it at.
 */
export type SidePartToken<V> = { readonly part: string; readonly "~value"?: (value: V) => V };

/** What `/v1/web`'s `plugin(name)` answers: `/v1`'s `Plugin`, `component` and `sidePart`. */
export type WebPlugin<P extends string> = Plugin<P> & {
	/** A component token named `<plugin>.<short>` (see `defineComponent`). */
	component<Props extends object>(short: string): ComponentToken<Props> & FunctionComponent<Props>;
	/** A side entry's token named `<plugin>.<short>`, its piece holding a `V` (target §18, `SessionParts`). */
	sidePart<V>(short: string): SidePartToken<V>;
	/**
	 * A page slot named `<plugin>.<short>` whose value is JSON (`StoredSlotValue`: `null` says absence, as a record
	 * can't hold `undefined`): data kept for the page's life across plugin reloads, at its first `initial` per part,
	 * and with `stored` in browser storage per person and device too (`usePageSlot`, `slotOf`).
	 */
	pageSlot<T extends StoredSlotValue>(
		short: string,
		options: { readonly initial: T; readonly stored?: SlotStorage<T> },
	): PageSlot<T>;
	/**
	 * A page slot named `<plugin>.<short>` of any data (`undefined` too): kept for the page's life across plugin
	 * reloads, at its first `initial` per part, never stored (`usePageSlot`, `slotOf`).
	 */
	pageSlot<T extends SlotValue>(short: string, options: { readonly initial: T; readonly stored?: never }): PageSlot<T>;
};

// A request type's one form in the transcript and in the answering sheet.
export {
	ChoiceForm,
	type ChoiceFormProps,
	RequestCard,
	type RequestFormProps,
	RequestSheet,
	requestForm,
} from "../../things/request-forms.ts";
export { type RequestSettlement, useRequest } from "../../things/use-request.ts";
