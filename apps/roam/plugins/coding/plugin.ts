// The maker of the coding plugin's names (`knolo.coding.<short>`) and the tokens of the coding app and the project view.
// It imports nothing of the plugin's, so every file declaring a name imports it without a cycle; the tokens are made
// beside the maker, never in another module that waits for it, so a file importing this one first finds the maker made.

import { plugin } from "@knolo/roam/v1";

/** The maker of the plugin's names. */
export const codingPlugin = plugin("knolo.coding");

/** The coding app (`knolo.coding.app`): the token other plugins name it by (`Recommended`, "Opens with", a `Face`). */
export const CodingApp = codingPlugin.app("app");

/** The project kind's own view (`knolo.coding.project`): the token other plugins name it by ("Opens with"). */
export const ProjectView = codingPlugin.view("project");
