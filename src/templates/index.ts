/**
 * templates/index.ts
 * Built-in starting points for File → New from template. A template is an
 * ordinary project; starting from one makes an independent copy.
 *
 * To add one: design it in the app, File → Export, drop the .ussd.json here
 * and list it below.
 */
import type { USSDLine, USSDProject, USScreen } from "../models/types";
import { createDefaultProject, newId, normalizeProject } from "../models/types";
import { presetById } from "../core/input-presets";
import merchantTermLoan from "./merchant-term-loan.json";

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  build: () => USSDProject;
}

function screen(id: string, title: string, items: string[] = [], extra: Partial<USScreen> = {}): USScreen {
  const lines: USSDLine[] = [
    { type: "title", text: title },
    ...items.map((text) => ({ type: "item" as const, text })),
  ];
  return {
    id,
    start: 1,
    lines,
    input: { type: "none", prompt: "" },
    actions: { cancel: "Cancel", send: "Send" },
    ...extra,
  };
}

function question(presetId: string) {
  const preset = presetById(presetId)!;
  return { ...preset.input, prompt: "", preset: preset.id };
}

/** A short wallet journey: send money to a mobile number, confirmed with a PIN. */
function sendMoney(): USSDProject {
  const p = createDefaultProject("Send Money");
  p.settings.ussdCode = "*127#";
  const menu = screen("sm-menu", "Welcome", ["Send Money", "Buy Airtime", "Pay Bill", "My Account"]);
  menu.lines[1].target = "sm-phone";
  p.screens = [
    menu,
    screen("sm-phone", "Enter recipient mobile number", [], {
      input: question("mobile-et"),
      onSubmit: "sm-amount",
    }),
    screen("sm-amount", "Enter amount", [], { input: question("amount"), onSubmit: "sm-pin" }),
    screen("sm-pin", "Send ETB xxx to 09xxxxxxxx\nFee: ETB xx\nEnter PIN", [], {
      input: question("pin"),
      onSubmit: "sm-done",
    }),
    screen("sm-done", "You have sent ETB xxx to 09xxxxxxxx. Balance: ETB xxx."),
  ];
  return p;
}

export const TEMPLATES: ProjectTemplate[] = [
  {
    id: "merchant-term-loan",
    name: "Merchant Term Loan",
    description: "Opt-in, stock finance, working capital, repayment and opt-out (*727#).",
    build: () => normalizeProject(merchantTermLoan)!,
  },
  {
    id: "send-money",
    name: "Send Money",
    description: "Menu, recipient number, amount and PIN confirmation.",
    build: sendMoney,
  },
];

/** A fresh, independent copy of a template, ready to edit and save. */
export function projectFromTemplate(id: string): USSDProject | null {
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) return null;
  return { ...t.build(), id: newId(), updatedAt: new Date().toISOString() };
}
