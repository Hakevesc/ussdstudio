/**
 * main.tsx
 * Restores the most recently edited project on refresh and boots React.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { initAutosave } from "./storage/autosave";
import { getLastProject } from "./storage/project-storage";
import { useProjectStore } from "./store/useProjectStore";
import "./styles.css";

// Paint the saved theme before React mounts, so the app never flashes the
// wrong palette on load.
document.documentElement.setAttribute(
  "data-theme",
  useProjectStore.getState().theme
);

initAutosave();

async function bootstrap() {
  const last = await getLastProject();
  if (last) {
    useProjectStore.getState().loadProject(last);
  }
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

void bootstrap();