/**
 * core/validation/character.ts
 * Character-limit and pagination checks, run per language (Phase 4.1 §16, §17).
 *
 * The unit under test is a *rendered page*, not an authored screen: the author
 * writes one screen with fifteen options and the engine splits it, so "does
 * this fit?" is only a meaningful question about the pages that come out. Each
 * configured language is checked separately, because the same flow renders to
 * different pages under GSM-7 and UCS-2.
 */
import type { USSDProject } from "../../models/types";
import { logicalIdOf, renderedPagesOf } from "../pagination";
import { titleOfScreen } from "../flow-graph";
import type { ValidationFinding } from "./types";

/** Fraction of the limit at which a page is worth mentioning. */
const NEAR_LIMIT = 0.9;

export function characterRules(project: USSDProject): ValidationFinding[] {
  const out: ValidationFinding[] = [];
  const languages = project.settings.languages ?? [];

  for (const lang of languages) {
    const pages = renderedPagesOf(project, lang.code);

    for (const page of pages) {
      // Findings are addressed to the screen the author can actually edit.
      const screenId = logicalIdOf(page.id);
      const where =
        page.pageCount > 1
          ? `“${titleOfScreen(page.screen)}” page ${page.pageIndex + 1}/${page.pageCount}`
          : `“${titleOfScreen(page.screen)}”`;

      if (page.overflow) {
        // The engine could not split this any further — one option on its own
        // already busts the limit, so no amount of pagination will fix it.
        out.push({
          severity: "error",
          rule: "char-limit",
          screenId,
          message:
            `${lang.label}: ${where} needs ${page.chars} ${lang.encoding} characters and the ` +
            `limit is ${lang.maxCharacters}. It cannot be split further — shorten the text.`,
        });
      } else if (page.chars >= lang.maxCharacters * NEAR_LIMIT) {
        out.push({
          severity: "info",
          rule: "char-limit",
          screenId,
          message: `${lang.label}: ${where} is close to the limit — ${page.chars}/${lang.maxCharacters} ${lang.encoding}.`,
        });
      }

      if (page.rows > 0 && page.rows > 10) {
        out.push({
          severity: "warning",
          rule: "pagination",
          screenId,
          message: `${lang.label}: ${where} wraps to ${page.rows} rows, more than a handset shows.`,
        });
      }
    }

    // Pagination itself is worth reporting: the designer wrote one screen and
    // is getting several, and in a second language they may get more.
    const split = new Map<string, number>();
    for (const page of pages) {
      if (page.pageCount > 1 && page.pageIndex === 0) split.set(page.logicalId, page.pageCount);
    }
    for (const [screenId, count] of split) {
      const first = pages.find((p) => p.logicalId === screenId);
      out.push({
        severity: "info",
        rule: "pagination",
        screenId,
        message: `${lang.label}: “${titleOfScreen(first!.screen)}” renders as ${count} pages.`,
      });
    }
  }

  return out;
}

/** Per-language summary for the Flow Health panel (Phase 4.1 §17). */
export interface LanguageHealth {
  code: string;
  label: string;
  encoding: string;
  limit: number;
  pages: number;
  /** Pages that cannot be made to fit. */
  over: number;
  /** Longest page, in characters. */
  worst: number;
  screensSplit: number;
}

export function languageHealth(project: USSDProject): LanguageHealth[] {
  return (project.settings.languages ?? []).map((lang) => {
    const pages = renderedPagesOf(project, lang.code);
    const split = new Set(pages.filter((p) => p.pageCount > 1).map((p) => p.logicalId));
    return {
      code: lang.code,
      label: lang.label,
      encoding: lang.encoding,
      limit: lang.maxCharacters,
      pages: pages.length,
      over: pages.filter((p) => p.overflow).length,
      worst: pages.reduce((m, p) => Math.max(m, p.chars), 0),
      screensSplit: split.size,
    };
  });
}
