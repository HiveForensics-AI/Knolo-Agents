// The packages probe (`test/host-packages.test.ts`, `test/check-value.test.ts`): a web facet with no packages of its
// own that imports every host package the page shares beside React and Knolo UI (React DOM, Marked, Knolo UI's Markdown, the
// Base UI parts) and the icons from `/v1/web`, and renders each; it builds only while each is a host
// package and loads only while the page hands each out. What one shared instance makes possible is shown on the page:
// React DOM's `createPortal` is `/v1/web`'s, Base UI's collapsible parts are Knolo UI's (its trigger and panel open
// inside Knolo UI's root), Knolo UI's Markdown parses and renders with the page's Knolo UI, and `checkValue` of `/v1` answers
// on the page. Test code: plain elements where Knolo UI's would add nothing.

import { Accordion } from "@base-ui/react/accordion";
import { Autocomplete } from "@base-ui/react/autocomplete";
import { Button } from "@base-ui/react/button";
import { Collapsible } from "@base-ui/react/collapsible";
import { ContextMenu } from "@base-ui/react/context-menu";
import { Popover } from "@base-ui/react/popover";
import { Tooltip } from "@base-ui/react/tooltip";
import { parse } from "@knolo/markdown/core";
import { Markdown } from "@knolo/markdown/react";
import { checkValue, defineFacet, int, obj } from "@knolo/roam/v1";
import {
	ArrowDownwardIcon,
	ArrowUpwardIcon,
	AutoAwesomeIcon,
	ChatBubbleIcon,
	CloseSmallIcon,
	CompressIcon,
	DockToRightIcon,
	DraftIcon,
	EditSquareIcon,
	ForumIcon,
	LanIcon,
	MoveUpIcon,
	ReplyIcon,
	RestartAltIcon,
	ShapesIcon,
	StepsIcon,
	StopCircleIcon,
	UploadFileIcon,
	createPortal as webPortal,
} from "@knolo/roam/v1/web";
import { PageRoot } from "@knolo/roam/v1/web/kit";
import { Collapsible as KnoloUICollapsible, mergeProps, useRender } from "@knolo/ui";
import { lexer } from "marked";
import type { ReactElement } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";

export default defineFacet((_host, self) => {
	self.contribute(PageRoot, PackagesProbe);
});

/** The icons `/v1/web` added for Max roam's port, by name. */
const ICONS = {
	ArrowDownwardIcon,
	ArrowUpwardIcon,
	AutoAwesomeIcon,
	ChatBubbleIcon,
	CloseSmallIcon,
	CompressIcon,
	DockToRightIcon,
	DraftIcon,
	EditSquareIcon,
	ForumIcon,
	LanIcon,
	MoveUpIcon,
	ReplyIcon,
	RestartAltIcon,
	ShapesIcon,
	StepsIcon,
	StopCircleIcon,
	UploadFileIcon,
};

/** What `checkValue` checks on the page. */
const Count = obj({ n: int() });

/** Every shared package rendered, each under its `data-*` mark. */
function PackagesProbe() {
	return (
		<main data-packages-probe>
			<p data-react-dom={String(createPortal === webPortal)} />
			<p data-react-dom-client={typeof createRoot} />
			<p data-marked={lexer("# Title")[0]?.type} />
			<p data-markdown-core={parse("# Title")[0]?.type} />
			<div data-markdown-react>
				<Markdown text="**bold**" />
			</div>
			<p data-shared-collapsible={String(Collapsible.Root === KnoloUICollapsible.Root)} />
			<KnoloUICollapsible.Root>
				<Collapsible.Trigger data-collapsible-trigger>more</Collapsible.Trigger>
				<Collapsible.Panel data-collapsible-panel>inside</Collapsible.Panel>
			</KnoloUICollapsible.Root>
			<Accordion.Root>
				<Accordion.Item value="one">
					<Accordion.Header>
						<Accordion.Trigger data-accordion-trigger>one</Accordion.Trigger>
					</Accordion.Header>
					<Accordion.Panel data-accordion-panel>first</Accordion.Panel>
				</Accordion.Item>
			</Accordion.Root>
			<Autocomplete.Root>
				<Autocomplete.Input aria-label="Search" data-autocomplete />
			</Autocomplete.Root>
			<Button data-button>press</Button>
			<Popover.Root>
				<Popover.Trigger data-popover-trigger>pop</Popover.Trigger>
				<Popover.Portal>
					<Popover.Positioner>
						<Popover.Popup data-popover-popup>popped</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
			<Tooltip.Provider>
				<Tooltip.Root>
					<Tooltip.Trigger data-tooltip-trigger>tip</Tooltip.Trigger>
				</Tooltip.Root>
			</Tooltip.Provider>
			<ContextMenu.Root>
				<ContextMenu.Trigger data-context-menu-trigger>menu</ContextMenu.Trigger>
			</ContextMenu.Root>
			<Rendered render={<em />} />
			<div data-icons>
				{Object.entries(ICONS).map(([name, Icon]) => (
					<Icon key={name} data-icon={name} />
				))}
			</div>
			<p data-check-good={String(checkValue(Count, { n: 1 }) === undefined)} />
			<p data-check-bad={checkValue(Count, { n: "one" }) ?? ""} />
		</main>
	);
}

/** An element through Knolo UI's `useRender`, its props merged with its `mergeProps` (Base UI's, re-exported). */
function Rendered({ render }: { readonly render: ReactElement }) {
	return useRender({ render, props: mergeProps({ "data-rendered": "a" }, { title: "merged" }) });
}
