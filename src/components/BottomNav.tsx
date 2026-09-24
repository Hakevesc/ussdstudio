/**
 * components/BottomNav.tsx
 * Bottom navigation: add/delete screens, edit-content mode, slide pagination.
 */
import { pageCountOf } from "../core/geometry";
import { useProjectStore } from "../store/useProjectStore";
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "./icons";

export function BottomNav() {
  const project = useProjectStore((s) => s.project);
  const gridPage = useProjectStore((s) => s.gridPage);
  const mode = useProjectStore((s) => s.mode);

  const addScreen = useProjectStore((s) => s.addScreen);
  const deleteCurrentScreen = useProjectStore((s) => s.deleteCurrentScreen);
  const toggleMode = useProjectStore((s) => s.toggleMode);
  const setGridPage = useProjectStore((s) => s.setGridPage);

  const pages = pageCountOf(project);

  return (
    <div id="navBar">
      {/* Middle Canvas Left Group: Add Screen | Edit Content (Done) | Delete */}
      <div className="nav-left-group">
        <button className="green" onClick={addScreen}>
          <PlusIcon size={15} />
          Add Screen
        </button>
        <button
          className={mode === "content" ? "editing-orange" : ""}
          onClick={toggleMode}
          title="Edit only the selected screen's list"
        >
          <PencilIcon size={15} />
          Edit Content
        </button>

        {mode === "content" && (
          <button
            className="green done-btn"
            onClick={toggleMode}
            title="Finish editing content"
          >
            <CheckIcon size={15} />
            Done
          </button>
        )}
        <button className="danger" disabled={project.screens.length <= 1} onClick={deleteCurrentScreen}>
          <TrashIcon size={15} />
          Delete
        </button>
      </div>

      {/* Middle Canvas Right Group: Prev | Page N of N | Next (aligned right of middle canvas) */}
      <div className="nav-mid-group">
        <button disabled={gridPage === 0} onClick={() => setGridPage(gridPage - 1)}>
          <ChevronLeftIcon size={15} />
          Prev
        </button>
        <span id="navInfo">
          Page {gridPage + 1} of {pages}
        </span>
        <button disabled={gridPage >= pages - 1} onClick={() => setGridPage(gridPage + 1)}>
          Next
          <ChevronRightIcon size={15} />
        </button>
      </div>
    </div>
  );
}