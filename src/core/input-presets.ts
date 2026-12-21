/**
 * core/input-presets.ts
 * Ready-made open-ended questions for mobile-money flows.
 *
 * A preset only fills in the screen's input settings (type, lengths, pattern,
 * bounds, error message); every value stays editable afterwards. Lengths and
 * limits are common defaults, not any one operator's rules, so designers are
 * expected to adjust them to the service they are drawing.
 */
import type { USSDInput } from "../models/types";

export interface InputPreset {
  id: string;
  label: string;
  group: string;
  /** Prompt put on the response line when the screen has none yet. */
  prompt: string;
  input: Omit<USSDInput, "prompt" | "preset" | "matchScreen">;
  /** Example entries the simulator offers when a screen has no test values of its own. */
  samples: { valid: string[]; invalid: string[] };
}

export const INPUT_PRESETS: InputPreset[] = [
  // --- People and accounts ---
  {
    id: "mobile-et",
    label: "Mobile number (09/07…)",
    group: "People and accounts",
    prompt: "Enter mobile number",
    input: {
      type: "phone",
      pattern: "^0[79]\\d{8}$",
      errorMessage: "Enter a 10-digit number starting with 09 or 07.",
    },
    samples: { valid: ["0911223344", "0712345678"], invalid: ["0811223344", "091122"] },
  },
  {
    id: "mobile-intl",
    label: "Mobile number (with country code)",
    group: "People and accounts",
    prompt: "Enter mobile number (2519…)",
    input: {
      type: "phone",
      pattern: "^251[79]\\d{8}$",
      errorMessage: "Enter the number as 2519XXXXXXXX or 2517XXXXXXXX.",
    },
    samples: { valid: ["251911223344", "251712345678"], invalid: ["0911223344"] },
  },
  {
    id: "agent",
    label: "Agent number",
    group: "People and accounts",
    prompt: "Enter agent number",
    input: { type: "number", minLength: 4, maxLength: 8, errorMessage: "Enter a valid agent number." },
    samples: { valid: ["123456", "20045"], invalid: ["12", "abc"] },
  },
  {
    id: "distributor",
    label: "Distributor number",
    group: "People and accounts",
    prompt: "Enter distributor number",
    input: {
      type: "number",
      minLength: 4,
      maxLength: 10,
      errorMessage: "Enter a valid distributor number.",
    },
    samples: { valid: ["10023", "4500871"], invalid: ["12", "abc"] },
  },
  {
    id: "merchant",
    label: "Merchant / till number",
    group: "People and accounts",
    prompt: "Enter merchant (till) number",
    input: {
      type: "number",
      minLength: 5,
      maxLength: 7,
      errorMessage: "Enter a valid merchant number.",
    },
    samples: { valid: ["123456", "56789"], invalid: ["12345678", "12"] },
  },
  {
    id: "bank-account",
    label: "Bank account number",
    group: "People and accounts",
    prompt: "Enter account number",
    input: {
      type: "number",
      minLength: 8,
      maxLength: 16,
      errorMessage: "Enter a valid account number (8–16 digits).",
    },
    samples: { valid: ["1000123456789"], invalid: ["1234"] },
  },
  {
    id: "full-name",
    label: "Full name",
    group: "People and accounts",
    prompt: "Enter full name",
    input: { type: "text", minLength: 2, maxLength: 50 },
    samples: { valid: ["Abebe Kebede"], invalid: ["A"] },
  },
  {
    id: "national-id",
    label: "National ID (Fayda)",
    group: "People and accounts",
    prompt: "Enter national ID number",
    input: {
      type: "number",
      minLength: 12,
      maxLength: 16,
      errorMessage: "Enter a valid ID number (12–16 digits).",
    },
    samples: { valid: ["123456789012"], invalid: ["12345"] },
  },
  {
    id: "tin",
    label: "Tax ID (TIN)",
    group: "People and accounts",
    prompt: "Enter TIN",
    input: { type: "number", minLength: 10, maxLength: 10, errorMessage: "Enter a 10-digit TIN." },
    samples: { valid: ["0012345678"], invalid: ["12345"] },
  },
  {
    id: "date-of-birth",
    label: "Date of birth (DDMMYYYY)",
    group: "People and accounts",
    prompt: "Enter date of birth (DDMMYYYY)",
    input: {
      type: "number",
      pattern: "^(0[1-9]|[12]\\d|3[01])(0[1-9]|1[0-2])(19|20)\\d{2}$",
      errorMessage: "Enter the date as DDMMYYYY, e.g. 15041990.",
    },
    samples: { valid: ["15041990"], invalid: ["32131990"] },
  },

  // --- Money ---
  {
    id: "amount",
    label: "Amount",
    group: "Money",
    prompt: "Enter amount",
    input: { type: "amount", min: 1, max: 100000 },
    samples: { valid: ["250", "5000"], invalid: ["0", "200000"] },
  },
  {
    id: "airtime-amount",
    label: "Airtime amount",
    group: "Money",
    prompt: "Enter airtime amount",
    input: { type: "amount", min: 5, max: 1000 },
    samples: { valid: ["10", "100"], invalid: ["2", "5000"] },
  },
  {
    id: "loan-amount",
    label: "Loan amount",
    group: "Money",
    prompt: "Enter loan amount",
    input: { type: "amount", min: 50, max: 50000 },
    samples: { valid: ["500", "10000"], invalid: ["10", "90000"] },
  },
  {
    id: "months",
    label: "Number of months / quantity",
    group: "Money",
    prompt: "Enter number of months",
    input: { type: "number", min: 1, max: 12 },
    samples: { valid: ["3", "6"], invalid: ["0", "13"] },
  },

  // --- Bills and references ---
  {
    id: "bill-ref",
    label: "Bill / reference number",
    group: "Bills and references",
    prompt: "Enter bill reference number",
    input: {
      type: "text",
      pattern: "^[A-Za-z0-9-]{4,20}$",
      errorMessage: "Use 4–20 letters, digits or dashes.",
    },
    samples: { valid: ["INV-2024-01"], invalid: ["a b"] },
  },
  {
    id: "meter",
    label: "Meter / customer number",
    group: "Bills and references",
    prompt: "Enter meter number",
    input: {
      type: "number",
      minLength: 6,
      maxLength: 13,
      errorMessage: "Enter a valid meter number.",
    },
    samples: { valid: ["01234567890"], invalid: ["123"] },
  },
  {
    id: "voucher",
    label: "Voucher / card number",
    group: "Bills and references",
    prompt: "Enter voucher number",
    input: {
      type: "number",
      minLength: 12,
      maxLength: 16,
      errorMessage: "Enter the 12–16 digit voucher number.",
    },
    samples: { valid: ["123456789012"], invalid: ["1234"] },
  },
  {
    id: "remark",
    label: "Remark / reason (optional)",
    group: "Bills and references",
    prompt: "Enter reason (optional)",
    input: { type: "text", required: false, maxLength: 30 },
    samples: { valid: ["School fees"], invalid: ["xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"] },
  },

  // --- Security ---
  {
    id: "pin",
    label: "PIN (4 digits)",
    group: "Security",
    prompt: "Enter PIN",
    input: { type: "pin", minLength: 4, maxLength: 4, errorMessage: "Enter your 4-digit PIN." },
    samples: { valid: ["1234"], invalid: ["12345", "12"] },
  },
  {
    id: "new-pin",
    label: "New PIN",
    group: "Security",
    prompt: "Enter new PIN",
    input: { type: "pin", minLength: 4, maxLength: 4, errorMessage: "The PIN must be 4 digits." },
    samples: { valid: ["4321"], invalid: ["12"] },
  },
  {
    id: "confirm-pin",
    label: "Confirm PIN",
    group: "Security",
    prompt: "Confirm new PIN",
    input: { type: "pin", minLength: 4, maxLength: 4, errorMessage: "The PINs do not match." },
    samples: { valid: ["4321"], invalid: ["abcd"] },
  },
  {
    id: "otp",
    label: "Verification code (OTP)",
    group: "Security",
    prompt: "Enter verification code",
    input: {
      type: "number",
      minLength: 6,
      maxLength: 6,
      errorMessage: "Enter the 6-digit code sent to you.",
    },
    samples: { valid: ["123456"], invalid: ["1234"] },
  },
];

export function presetById(id: string | undefined): InputPreset | undefined {
  return id ? INPUT_PRESETS.find((p) => p.id === id) : undefined;
}

/** Presets bucketed by group, in list order, for a grouped dropdown. */
export function presetGroups(): Array<{ group: string; presets: InputPreset[] }> {
  const out: Array<{ group: string; presets: InputPreset[] }> = [];
  for (const p of INPUT_PRESETS) {
    const g = out.find((x) => x.group === p.group);
    if (g) g.presets.push(p);
    else out.push({ group: p.group, presets: [p] });
  }
  return out;
}
