// Exposes Review in the Inbox and transcript using the default Yes/No form.

import { defineFacet } from "@knolo/roam/v1";
import { DraftIcon, requestForm } from "@knolo/roam/v1/web";
import { Review } from "./contract.ts";

export default defineFacet((_host, self) =>
	requestForm(self, Review, undefined, { icon: () => <DraftIcon data-review-icon="" /> }),
);
