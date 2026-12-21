/**
 * main.tsx
 * Restores the most recently edited project on refresh and boots React.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { initAutosave } from "./storage/autosave";
import { getLastProject, saveProject } from "./storage/project-storage";
import { projectFromHash } from "./storage/share-link";
import { useProjectStore } from "./store/useProjectStore";
import "./styles.css";

// Paint the saved theme before React mounts, so the app never flashes the
// wrong palette on load.
document.documentElement.setAttribute(
  "data-theme",
  useProjectStore.getState().theme
);

initAutosave();

/**
 * Opens the project carried by a share link, if the URL holds one. The copy is
 * saved right away so it survives a refresh, and the fragment is cleared so a
 * refresh does not import it a second time.
 */
async function openSharedProject(): Promise<boolean> {
  try {
    const shared = await projectFromHash(location.hash);
    if (!shared) return false;
    await saveProject(shared);
    useProjectStore.getState().loadProject(shared);
    useProjectStore.getState().setSharedCopy(true);
    return true;
  } catch (err) {
    console.error("Could not open the share link:", err);
    alert("This share link could not be opened. It may have been cut off when it was copied.");
    return false;
  } finally {
    if (location.hash.startsWith("#share=")) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }
}

async function bootstrap() {
  if (!(await openSharedProject())) {
    const last = await getLastProject();
    if (last) {
      useProjectStore.getState().loadProject(last);
    }
  }
  // A link pasted into a tab that already has the app open only changes the hash.
  window.addEventListener("hashchange", () => void openSharedProject());
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

void bootstrap();