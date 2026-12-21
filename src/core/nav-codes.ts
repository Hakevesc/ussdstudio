/**
 * core/nav-codes.ts
 * The footer navigation a flow uses — Back, Home and Next page — as codes
 * and names set in the project settings, instead of the fixed "* Back",
 * "** Home" and "99. Next".
 *
 * Code that has the project at hand reads `navOf(project)`. The few helpers
 * that only see one screen (option numbering, line formatting, the phone
 * card) read `activeNav()`, which the store keeps in step with the open
 * project (see useProjectStore).
 */
import type { NavCodes, USSDProject } from "../models/types";
import { DEFAULT_NAV } from "../models/types";

let current: NavCodes = DEFAULT_NAV;

export function setActiveNav(nav: NavCodes | undefined): void {
  current = nav ?? DEFAULT_NAV;
}

export function activeNav(): NavCodes {
  return current;
}

export function navOf(project: Pick<USSDProject, "settings">): NavCodes {
  return project.settings.nav ?? DEFAULT_NAV;
}

/** A footer row as it is written on screen, e.g. "* Back" or "00 Back". */
export function footerText(code: string, label: string): string {
  return label ? code + " " + label : code;
}

/** The option number a "next page" row answers to; NaN when the code is not a number. */
export function nextNumber(nav: NavCodes = current): number {
  return /^\d+$/.test(nav.next.code) ? Number(nav.next.code) : NaN;
}

/** "99. More" for a numeric code, "# More" otherwise. */
export function nextRowText(label: string, nav: NavCodes = current): string {
  const code = nav.next.code;
  return /^\d+$/.test(code) ? code + ". " + label : footerText(code, label);
}
