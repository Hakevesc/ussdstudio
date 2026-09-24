/**
 * storage/autosave.ts
 * Debounced autosave: any store change that marks the project "dirty" is
 * written to IndexedDB shortly after it happens.
 */
import { useProjectStore } from "../store/useProjectStore";
import { saveProject } from "./project-storage";

const AUTOSAVE_DELAY_MS = 500;

export function initAutosave(): void {
  let timer: number | undefined;

  useProjectStore.subscribe((state, prev) => {
    if (state.saveState !== "dirty") return;
    if (state.project === prev.project) return;

    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      // saveProject deep-clones, so the live reference doubles as the token we
      // compare against afterwards: an edit made mid-write leaves the project
      // "dirty" instead of falsely flipping the badge to "Saved".
      const pending = useProjectStore.getState().project;
      useProjectStore.getState().markSaving();
      saveProject(pending)
        .catch((err) => console.error("Autosave failed:", err))
        .finally(() => {
          if (useProjectStore.getState().project === pending) {
            useProjectStore.getState().markSaved();
          }
        });
    }, AUTOSAVE_DELAY_MS);
  });
}