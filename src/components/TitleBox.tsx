/**
 * components/TitleBox.tsx
 * Sidebar box for the current screen's title. Value reseeds when the
 * selected screen changes and commits on Enter / blur, mirroring the
 * original prototype.
 */
import { useEffect, useState } from "react";
import { selectCurrentTitle, useProjectStore } from "../store/useProjectStore";
import { PlusIcon } from "./icons";

export function TitleBox() {
  const title = useProjectStore(selectCurrentTitle);
  const currentScreenId = useProjectStore((s) => s.currentScreenId);
  const applyTitle = useProjectStore((s) => s.applyTitle);

  const [value, setValue] = useState(title);

  useEffect(() => {
    setValue(title);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScreenId]);

  const commit = () => {
    if (value.trim()) {
      applyTitle(value);
    } else {
      setValue(title);
    }
  };

  const isDirty = value !== title;

  return (
    <div className="titleWrap">
      <p>Title text (current screen)</p>
      <input
        id="titleText"
        placeholder="e.g. Welcome to M-PESA"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
        onBlur={commit}
      />
      {isDirty && (
        <button id="btnTitleAdd" onClick={commit}>
          <PlusIcon size={14} />
          Add / Update Title
        </button>
      )}
    </div>
  );
}