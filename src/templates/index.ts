/**
 * templates/index.ts
 * Built-in starting points for File → New from template. A template is an
 * ordinary project; starting from one makes an independent copy.
 *
 * To add one: design it in the app, File → Export, drop the .ussd.json here
 * and list it below.
 */
import type { ProjectFlow, USSDLine, USSDProject, USScreen } from "../models/types";
import { createDefaultProject, newId, normalizeProject } from "../models/types";
import { findFlows } from "../core/flows";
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

/**
 * Merchant Term Loan's processes, each as its screens in order with the option
 * taken ("06:1" is screen mtl-06, option 1). "Loans" opens the activation
 * offer for a new merchant and the loan menu for an active one. The first five
 * go right; the rest are the ways each can fail.
 */
const MERCHANT_FLOWS: Array<[name: string, path: string]> = [
  ["Activate", "01:4 02:1 03:1 04"],
  ["Stock Finance", "01:4 06:1 07:1 08 09 10 11"],
  ["Working Capital", "01:4 06:2 16:2 17 18 19"],
  ["Repay Loan", "01:4 06:3 21:1 22:2 23 24 25"],
  ["Deactivate", "01:4 06:4 28 29"],
  ["Activate: service failed", "01:4 02:1 03:1 05"],
  ["Stock Finance: no limit", "01:4 06:1 07:1 13"],
  ["Stock Finance: unpaid loan", "01:4 06:1 07:1 14"],
  ["Stock Finance: invalid till", "01:4 06:1 07:1 08 15"],
  ["Stock Finance: payment failed", "01:4 06:1 07:1 08 09 10 12"],
  ["Working Capital: unpaid loan", "01:4 06:2 16:2 20"],
  ["Repay Loan: low balance", "01:4 06:3 21:1 22:2 23 24 26"],
  ["Repay Loan: no active loans", "01:4 06:3 27"],
  ["Deactivate: unpaid loans", "01:4 06:4 28 30"],
  ["Deactivate: service failed", "01:4 06:4 28 31"],
];

function merchantFlows(): ProjectFlow[] {
  return MERCHANT_FLOWS.map(([name, path]) => ({
    id: newId(),
    name,
    steps: path.split(" ").map((step) => {
      const [screen, answer] = step.split(":");
      return { screen: "mtl-" + screen, ...(answer ? { answer } : {}) };
    }),
  }));
}

/** The flows to offer for a project that has none yet. */
export function suggestFlows(project: USSDProject): ProjectFlow[] {
  const ids = new Set(project.screens.map((s) => s.id));
  // A project started from the template keeps its screen ids.
  const known = merchantFlows().filter((f) => f.steps.every((s) => ids.has(s.screen)));
  return known.length ? known : findFlows(project);
}

export const TEMPLATES: ProjectTemplate[] = [
  {
    id: "merchant-term-loan",
    name: "Merchant Term Loan",
    description: "Opt-in, stock finance, working capital, repayment and opt-out (*727#).",
    build: () => ({ ...normalizeProject(merchantTermLoan)!, flows: merchantFlows() }),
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
