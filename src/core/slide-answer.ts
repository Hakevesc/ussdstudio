/**
 * core/slide-answer.ts
 * The answer a slide shows on each screen, so an exported deck reads as a
 * walk-through: the option picked on a menu (highlighted, its number in the
 * reply box) and the entry typed on a question.
 *
 * The author can set it per screen; otherwise a menu picks the option that
 * leads to the nearest screen after it (the next step of the deck), and a
 * question shows its first valid test entry.
 */
import type { USSDProject, USScreen } from "../models/types";
import { optionRoutes } from "./flow-graph";
import { presetById } from "./input-presets";

export interface SlideAnswer {
  /** Authored line index of the chosen option, or null for a typed answer. */
  lineIndex: number | null;
  /** What the reply box shows. */
  text: string;
}

/** The first valid entry a question screen offers for testing. */
export function sampleEntry(screen: USScreen): string | undefined {
  return screen.input.validValues?.[0] ?? presetById(screen.input.preset)?.samples.valid[0];
}

export function slideAnswer(project: USSDProject, screen: USScreen): SlideAnswer | null {
  if (!project.settings.showAnswers || screen.hideAnswer) return null;

  if (screen.input.type !== "none") {
    const text = screen.slideAnswer ?? sampleEntry(screen);
    if (!text) return null;
    // A PIN is never shown in the clear, on a handset or on a slide.
    return { lineIndex: null, text: screen.input.type === "pin" ? "•".repeat(text.length) : text };
  }

  const routes = optionRoutes(screen);
  if (screen.slideAnswer) {
    const picked = routes.find((r) => String(r.number) === screen.slideAnswer);
    return picked
      ? { lineIndex: picked.lineIndex, text: String(picked.number) }
      : { lineIndex: null, text: screen.slideAnswer };
  }

  // The option that moves the story forward: the one whose screen comes
  // soonest after this one in the deck.
  const order = new Map(project.screens.map((s, i) => [s.id, i]));
  const here = order.get(screen.id) ?? -1;
  let best: { lineIndex: number; number: number; at: number } | null = null;
  for (const r of routes) {
    const at = r.target ? order.get(r.target) : undefined;
    if (at === undefined || at <= here) continue;
    if (!best || at < best.at) best = { lineIndex: r.lineIndex, number: r.number, at };
  }
  return best ? { lineIndex: best.lineIndex, text: String(best.number) } : null;
}
