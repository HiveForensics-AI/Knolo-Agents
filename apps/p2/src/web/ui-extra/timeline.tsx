// p2's Timeline, built beside @knolo/ui 0.3.0: ported from Knolo UI's source as
// vendored on the p2-knolo branch, with its styles in ui-extra.css. Timeline is still missing
// from @knolo/ui, so this is not a drop-in replacement.
import { ChevronRightIcon } from "@knolo/icons/chevron-right";
import {
	type ComponentPropsWithRef,
	createContext,
	type ReactNode,
	type RefObject,
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";
import "./ui-extra.css";

/** Whether the root has rendered once: items mounted after that arrive. */
const ReadyContext = createContext<RefObject<boolean> | null>(null);

const classes = (...names: (string | undefined)[]) => names.filter(Boolean).join(" ");

/**
 * A vertical list of steps on a rail, in order, such as the steps of a running task. Renders an `ol`. Items added after
 * the first render slide in.
 */
function TimelineRoot({ className, ...props }: ComponentPropsWithRef<"ol">) {
	const ready = useRef(false);
	useEffect(() => {
		ready.current = true;
	}, []);
	return (
		<ReadyContext value={ready}>
			<ol {...props} className={classes("knolo-timeline", className)} />
		</ReadyContext>
	);
}

export type TimelineItemStatus = "running" | "done" | "error";

const STATUS_LABELS: Record<TimelineItemStatus, string> = { running: "Running", done: "Done", error: "Failed" };

export interface TimelineItemProps extends Omit<ComponentPropsWithRef<"li">, "title" | "onClick" | "children"> {
	/** The step's state: `running` breathes, `error` is negative. Default `done`. */
	status?: TimelineItemStatus | undefined;
	/** The marker's accessible name; by default "Running", "Done" or "Failed", by status. */
	statusLabel?: string | undefined;
	/** The marker, such as an icon for the kind of step. A small dot without one. */
	icon?: ReactNode;
	/** The step's title, on one line, truncated with an ellipsis. */
	title: ReactNode;
	/** A line below the title, truncated with an ellipsis. */
	description?: ReactNode;
	/** Sets the description in the code font, for commands and output. */
	code?: boolean | undefined;
	/** Makes the step a button with a trailing chevron, for steps that open more detail. */
	onClick?: (() => void) | undefined;
	/** Whether the inline detail is open, exposed on the step's button. */
	expanded?: boolean;
	/** An inline detail beneath the step, outside its button. */
	children?: ReactNode;
}

/** One step: a marker on the rail beside its title, and an optional description. Renders an `li`. */
function TimelineItem({
	status = "done",
	statusLabel,
	icon,
	title,
	description,
	code = false,
	onClick,
	expanded,
	children,
	className,
	ref,
	...props
}: TimelineItemProps) {
	const ready = useContext(ReadyContext);
	const element = useRef<HTMLLIElement | null>(null);
	const itemRef = useCallback(
		(node: HTMLLIElement | null) => {
			element.current = node;
			if (typeof ref === "function") ref(node);
			else if (ref) ref.current = node;
		},
		[ref],
	);
	// An item mounted after the timeline first rendered slides in.
	useLayoutEffect(() => {
		if (ready?.current) element.current?.setAttribute("data-arriving", "");
	}, [ready]);
	const content = (
		<>
			<span
				className="knolo-timeline-marker"
				data-status={status}
				role="img"
				aria-label={statusLabel ?? STATUS_LABELS[status]}
			>
				{icon ?? <span className="knolo-timeline-dot" />}
			</span>
			<span className="knolo-timeline-body">
				<span className="knolo-timeline-text">
					<span className="knolo-timeline-title">{title}</span>
					{description != null && description !== false && (
						<span className="knolo-timeline-description" data-code={code || undefined}>
							{description}
						</span>
					)}
				</span>
				{onClick && (
					<span className="knolo-timeline-chevron">
						<ChevronRightIcon />
					</span>
				)}
			</span>
		</>
	);
	return (
		<li
			{...props}
			ref={itemRef}
			className={classes("knolo-timeline-item", className)}
			data-status={status}
			data-expanded={expanded}
		>
			{onClick ? (
				<button type="button" className="knolo-timeline-step" onClick={() => onClick()} aria-expanded={expanded}>
					{content}
				</button>
			) : (
				<div className="knolo-timeline-step">{content}</div>
			)}
			{children}
		</li>
	);
}

export const Timeline = { Root: TimelineRoot, Item: TimelineItem };
