/**
 * components/ScreenGrid.tsx
 * The 4-column phone grid for the current slide page. Card height follows the
 * configured rows per slide, capped at the 2-row size so cards stay one
 * consistent size instead of stretching on a 1-row slide, and each card
 * shrinks its own contents (--pscale) until the whole screen fits. Labels wrap
 * differently at every size, so the fit is measured rather than predicted.
 */
import { useEffect, useLayoutEffect, useRef } from "react";
import {
  MIN_CARD_SCALE,
  MIN_FIT_SCALE,
  cardHeight,
  estimateCardHeight,
  screensPerPage,
} from "../core/geometry";
import { titleOfScreen } from "../core/flow-graph";
import { selectRenderedPages, useProjectStore } from "../store/useProjectStore";
import { PhoneScreen } from "./PhoneScreen";
import { slideAnswer } from "../core/slide-answer";

/** Keep in sync with the `#preview` grid gap in styles.css. */
const GRID_GAP = 16;
/** Binary-search steps used to find the largest scale that still fits. */
const FIT_STEPS = 7;

/**
 * True when nothing on the card is being clipped at the current scale — the
 * option list still shows every row, and the card's widest content (the
 * Cancel/Send row, an unbreakable label) still sits inside its column.
 */
function fits(card: HTMLElement, lines: HTMLElement): boolean {
  return (
    lines.scrollHeight <= lines.clientHeight + 0.5 &&
    card.scrollWidth <= card.clientWidth + 0.5
  );
}

/**
 * Shrinks one card's contents to the largest scale that still shows the whole
 * screen. Full size is the ceiling — a card never scales past 1, so a screen
 * with few options stays a phone rather than stretching to fill its row.
 *
 * Measured rather than calculated: font size changes how many labels wrap, so
 * an arithmetic estimate would either crop or waste space. `fits` is monotonic
 * in the scale (bigger type never needs less room), so a binary search lands
 * on the boundary.
 */
function fitCard(phone: HTMLElement): void {
  const lines = phone.querySelector<HTMLElement>(".lines");
  const card = phone.querySelector<HTMLElement>(".card");
  if (!lines || !card) return;

  phone.style.setProperty("--pscale", "1");
  if (fits(card, lines)) return;

  let lo = MIN_FIT_SCALE;
  let hi = 1;
  let best = MIN_FIT_SCALE;
  for (let i = 0; i < FIT_STEPS; i++) {
    const mid = (lo + hi) / 2;
    phone.style.setProperty("--pscale", String(mid));
    if (fits(card, lines)) {
      best = mid;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  phone.style.setProperty("--pscale", best.toFixed(3));
}

export function ScreenGrid() {
  // Cards are the *rendered* pages, not the authored screens: one screen with
  // fifteen options is several cards, and the engine decides where it breaks
  // (Phase 4.1 §12). Each page remembers which screen it came from, so an edit
  // still lands on the one real screen behind it.
  const pages = useProjectStore(selectRenderedPages);
  const settings = useProjectStore((s) => s.project.settings);
  const gridPage = useProjectStore((s) => s.gridPage);
  const currentScreenId = useProjectStore((s) => s.currentScreenId);
  const mode = useProjectStore((s) => s.mode);
  const stickScroll = useProjectStore((s) => s.stickScroll);

  const selectScreen = useProjectStore((s) => s.selectScreen);
  const selectLine = useProjectStore((s) => s.selectLine);
  const setLineText = useProjectStore((s) => s.setLineText);
  const setInput = useProjectStore((s) => s.setInput);
  const setActions = useProjectStore((s) => s.setActions);
  const consumeStick = useProjectStore((s) => s.consumeStick);
  const selectedLine = useProjectStore((s) => s.selectedLine);
  const project = useProjectStore((s) => s.project);

  const previewRef = useRef<HTMLDivElement>(null);

  const per = screensPerPage(settings);
  const start = gridPage * per;
  const end = Math.min(pages.length, start + per);
  const visible = pages.slice(start, end);

  const rows = settings.rowsPerSlide;
  // The ratio drives the frame's aspect-ratio, so it resizes the grid without
  // changing anything else the fit depends on. Re-fit on it directly rather
  // than waiting for the ResizeObserver to notice.
  const ratio = settings.ratio;
  // Below this height even the smallest legible scale cannot show a screen,
  // so the grid scrolls rather than cropping.
  const floor = Math.ceil(
    visible.reduce((max, p) => Math.max(max, estimateCardHeight(p.screen)), 0) * MIN_CARD_SCALE
  );
  // Re-fit whenever the content that drives wrapping changes.
  const signature = visible
    .map((p) => p.id + "#" + p.screen.lines.map((l) => l.type + l.text).join("|"))
    .join("~");

  useLayoutEffect(() => {
    const p = previewRef.current;
    if (!p) return;
    const apply = () => {
      // clientHeight includes the gutter the badges sit in, which is not
      // space the cards can use.
      const style = getComputedStyle(p);
      const gutter =
        (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
      const avail = Math.max(0, (p.clientHeight || 0) - gutter);
      // cardHeight floors rather than rounds: rounding up overflows the grid
      // by a pixel or two and turns a page that fits into a scrolling one.
      const ph = Math.max(floor, cardHeight(avail, rows, GRID_GAP));
      p.style.setProperty("--ph", ph + "px");
      p.querySelectorAll<HTMLElement>(".ussd").forEach(fitCard);
    };
    apply();
    // The first pass can run before fonts/scrollbars settle, and a window
    // resize does not always reach the observer, so re-apply on both.
    const raf = requestAnimationFrame(apply);
    const ro = new ResizeObserver(apply);
    ro.observe(p);
    window.addEventListener("resize", apply);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, [rows, ratio, floor, signature]);

  useEffect(() => {
    if (stickScroll) {
      const center = document.getElementById("center");
      if (center) center.scrollTop = 0;
      consumeStick();
    }
  }, [stickScroll, consumeStick]);

  return (
    <div id="preview" ref={previewRef}>
      {visible.map((page, idx) => {
        const s = page.screen;
        const isCurrent = page.id === currentScreenId;
        // A rendered line maps back to its index on the authored screen; -1
        // marks a row the engine generated, which cannot be edited.
        const originOf = (i: number) => page.lineMap[i] ?? -1;
        // The walk-through answer belongs to the authored screen: a chosen
        // option shows on the page that holds it, a typed entry on the last.
        const logical = project.screens.find((x) => x.id === page.logicalId);
        const ans = logical ? slideAnswer(project, logical) : null;
        let answer: { line: number | null; text: string } | null = null;
        if (ans && ans.lineIndex !== null) {
          const at = page.lineMap.indexOf(ans.lineIndex);
          if (at >= 0) answer = { line: at, text: ans.text };
        } else if (ans && page.pageIndex === page.pageCount - 1) {
          answer = { line: null, text: ans.text };
        }
        return (
          <div key={page.id} className="screen-col-wrap">
            <PhoneScreen
              screen={s}
              active={isCurrent}
              isEditing={mode === "content" && isCurrent}
              // "Edit Content" narrows editing to the selected screen so a stray
              // click cannot alter a neighbouring card.
              editable={mode === "content" ? isCurrent : true}
              dimmed={mode === "content" && !isCurrent}
              selectedLineIndex={
                selectedLine && selectedLine.screenId === page.id ? selectedLine.index : null
              }
              isLineEditable={(i) => originOf(i) >= 0}
              onSelect={() => selectScreen(page.id)}
              onSelectLine={(i) => selectLine(page.id, i)}
              onSetLineText={(i, t) => {
                const origin = originOf(i);
                if (origin >= 0) setLineText(page.logicalId, origin, t);
              }}
              onSetInput={(t) => setInput(page.logicalId, t)}
              onSetActions={(a) => setActions(page.logicalId, a)}
              answer={answer}
            />

            {/* The step description belongs to the screen, so it is shown once,
                against its first page, rather than repeated on every page. */}
            {rows === 1 && page.pageIndex === 0 && Boolean(s.description) && (
              <div
                className={"step-desc-card" + (isCurrent ? " active" : "")}
                onClick={() => selectScreen(page.id)}
              >
                <div className="step-desc-card-head">
                  <span className="step-desc-tag">Step {start + idx + 1}</span>
                  {idx < visible.length - 1 && <span className="step-desc-arrow">→</span>}
                </div>
                <div className="step-desc-title">{titleOfScreen(s)}</div>
                <div className="step-desc-card-body">
                  <p className="step-desc-text">{s.description}</p>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}