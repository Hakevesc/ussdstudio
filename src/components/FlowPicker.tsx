/**
 * components/FlowPicker.tsx
 * Menu of a project's flows, used by Run and the video window. Renders
 * nothing for a project without flows.
 */
import type { ProjectFlow } from "../models/types";

interface Props {
  flows: ProjectFlow[] | undefined;
  value: string | null;
  onChange: (id: string | null) => void;
  /** Name of the choice that uses no flow. */
  wholeLabel: string;
  disabled?: boolean;
}

export function FlowPicker({ flows, value, onChange, wholeLabel, disabled }: Props) {
  if (!flows?.length) return null;
  return (
    <label className="flow-picker">
      <span>Flow</span>
      <select value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{wholeLabel}</option>
        {flows.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
    </label>
  );
}
