/**
 * components/flow-connect.ts
 * Translates a React Flow connection into a project edit.
 *
 * Kept out of the component so the mapping — which handle means which option,
 * and what a deleted link should clear — is testable without a DOM.
 */

/** Handle ids encode what a connection means. */
export const OPTION_HANDLE = "opt:"; // opt:<lineIndex> — a numbered option
export const SUBMIT_HANDLE = "submit"; // the Send target of an input screen

export type ConnectionIntent =
  | { kind: "option"; screenId: string; lineIndex: number; target?: string }
  | { kind: "submit"; screenId: string; target?: string };

export interface HandleRef {
  source?: string | null;
  sourceHandle?: string | null;
  target?: string | null;
}

/**
 * Reads a connection (or an edge being removed) into the edit it represents.
 * Returns null when the handle is unrecognised or the link is a self-loop,
 * which USSD flows never want.
 */
export function readConnection(ref: HandleRef): ConnectionIntent | null {
  const { source, sourceHandle } = ref;
  const target = ref.target ?? undefined;
  if (!source || !sourceHandle) return null;
  if (target && target === source) return null;

  if (sourceHandle === SUBMIT_HANDLE) {
    return { kind: "submit", screenId: source, target };
  }
  if (sourceHandle.startsWith(OPTION_HANDLE)) {
    const lineIndex = Number(sourceHandle.slice(OPTION_HANDLE.length));
    if (!Number.isInteger(lineIndex) || lineIndex < 0) return null;
    return { kind: "option", screenId: source, lineIndex, target };
  }
  return null;
}

export interface ConnectionActions {
  setLineTarget: (screenId: string, index: number, target: string | undefined) => void;
  setOnSubmit: (screenId: string, target: string | undefined) => void;
}

/** Applies a connection to the project. Pass no target to clear the link. */
export function applyConnection(ref: HandleRef, actions: ConnectionActions): boolean {
  const intent = readConnection(ref);
  if (!intent) return false;
  if (intent.kind === "submit") actions.setOnSubmit(intent.screenId, intent.target);
  else actions.setLineTarget(intent.screenId, intent.lineIndex, intent.target);
  return true;
}
