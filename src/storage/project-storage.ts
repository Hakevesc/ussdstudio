/**
 * storage/project-storage.ts
 * IndexedDB persistence via Dexie. Used for autosave, the saved-project
 * list, and restore-on-refresh.
 */
import Dexie, { type Table } from "dexie";
import type { USSDProject } from "../models/types";
import { normalizeProject } from "../models/types";

class USSDStudioDB extends Dexie {
  projects!: Table<USSDProject, string>;

  constructor() {
    super("ussd-studio");
    this.version(1).stores({ projects: "id, title, updatedAt" });
  }
}

export const db = new USSDStudioDB();

export async function saveProject(project: USSDProject): Promise<void> {
  const record: USSDProject = {
    ...cloneForStore(project),
    updatedAt: new Date().toISOString(),
  };
  await db.projects.put(record);
}

/**
 * Every read is migrated on the way out.
 *
 * Records written by an older build predate the language configuration and the
 * derived-pagination change, so handing one straight to the store would leave
 * `settings.languages` undefined and the pagination pages stored as screens.
 * `normalizeProject` is the one place that knows how to bring a file forward,
 * so all of them come through here — restore-on-refresh included.
 */
function migrate(raw: USSDProject | undefined): USSDProject | undefined {
  if (!raw) return undefined;
  return normalizeProject(raw) ?? undefined;
}

export async function getLastProject(): Promise<USSDProject | undefined> {
  return migrate((await db.projects.orderBy("updatedAt").reverse().first()) || undefined);
}

export async function listProjects(): Promise<USSDProject[]> {
  const rows = await db.projects.orderBy("updatedAt").reverse().toArray();
  return rows
    .map((r) => migrate(r))
    .filter((p): p is USSDProject => p !== undefined);
}

export async function deleteProject(id: string): Promise<void> {
  await db.projects.delete(id);
}

function cloneForStore(p: USSDProject): USSDProject {
  return JSON.parse(JSON.stringify(p)) as USSDProject;
}