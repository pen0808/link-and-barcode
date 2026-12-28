import { BARCODE_FORMAT_MAP, type BarcodeFormatId, type BarcodeSettings } from "./barcode-config";

export type BarcodeValidation =
  | {
      valid: true;
      /** Exact value to pass to JsBarcode after any disclosed check-digit or wrapper generation. */
      value: string;
      /** Value shown to the user beneath the preview (without start/stop letters for Codabar). */
      displayText: string;
      /** Human-readable explanation of any check digit or character transformation. */
      notes: string[];
    }
  | { valid: false; error: string };

const CODE39_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%";
const CODABAR_INNER = /^[0-9\-\$:\.\+\/]+$/;
const PRINTABLE_ASCII = /^[\x20-\x7E]+$/;
const CODE128A_PRINTABLE = /^[\x20-\x5F]+$/;
const UPC_E_EXPANSIONS = [
  "XX00000XXX", "XX10000XXX", "XX20000XXX", "XXX00000XX", "XXXX00000X",
  "XXXXX00005", "XXXXX00006", "XXXXX00007", "XXXXX00008", "XXXXX00009"
];

function sumWeighted(base: string, weight: (index: number) => number) {
  let sum = 0;
  for (let i = 0; i < base.length; i++) sum += Number(base[i]) * weight(i);
  return sum;
}

const checkFromSum = (sum: number) => (10 - (sum % 10)) % 10;

export function ean13CheckDigit(base12: string) {
  return String(checkFromSum(sumWeighted(base12, (i) => (i % 2 ? 3 : 1))));
}

export function ean8CheckDigit(base7: string) {
  return String(checkFromSum(sumWeighted(base7, (i) => (i % 2 ? 1 : 3))));
}

export function upcaCheckDigit(base11: string) {
  return String(checkFromSum(sumWeighted(base11, (i) => (i % 2 ? 1 : 3))));
}

export function itf14CheckDigit(base13: string) {
  return String(checkFromSum(sumWeighted(base13, (i) => (i % 2 ? 1 : 3))));
}

/** Mirrors JsBarcode's MSI mod-10 weighting (rightmost digit doubled). */
export function msiMod10(base: string) {
  let sum = 0;
  for (let i = 0; i < base.length; i++) {
    const n = Number(base[i]);
    if ((i + base.length) % 2 === 0) sum += n;
    else sum += (n * 2) % 10 + Math.floor((n * 2) / 10);
  }
  return checkFromSum(sum);
}

/** MSI mod-11 weights 2..7 from the right; raw 10/11 map to 0/1 for a single digit. */
export function msiMod11(base: string) {
  const weights = [2, 3, 4, 5, 6, 7];
  let sum = 0;
  for (let i = 0; i < base.length; i++) {
    const digit = Number(base[base.length - 1 - i]);
    sum += weights[i % weights.length] * digit;
  }
  const raw = (11 - (sum % 11)) % 11;
  if (raw === 10) return 0;
  if (raw === 11) return 1;
  return raw;
}

export function code39Mod43(base: string) {
  const sum = [...base].reduce((acc, ch) => acc + CODE39_CHARS.indexOf(ch), 0);
  return CODE39_CHARS[sum % 43];
}

/** Expand the 6 UPC-E digits + number system (0 or 1) into an 11-digit UPC-A base. */
export function expandUpceToUpcaBase(middle6: string, numberSystem: string) {
  const pattern = UPC_E_EXPANSIONS[Number(middle6[5])];
  let expanded = "";
  let index = 0;
  for (const ch of pattern) {
    expanded += ch === "X" ? middle6[index++] : ch;
  }
  return `${numberSystem}${expanded}`;
}

const fail = (error: string): BarcodeValidation => ({ valid: false, error });
const ok = (value: string, notes: string[] = [], displayText?: string): BarcodeValidation => ({
  valid: true,
  value,
  displayText: displayText ?? value,
  notes
});

const wrongChecksum = (label: string, expected: string) =>
  fail(`Invalid ${label} check digit. Expected ${expected} as the last digit, or enter one digit fewer to generate it automatically.`);

export function validateBarcodeInput(
  formatId: BarcodeFormatId,
  rawInput: string,
  settings: Pick<BarcodeSettings, "mod43"> = { mod43: false }
): BarcodeValidation {
  const config = BARCODE_FORMAT_MAP[formatId];
  const input = rawInput.trim();

  if (!input) return fail(`Enter ${config.label} data to generate a barcode.`);
  if (input.length > config.maxLength) {
    return fail(`${config.label} supports at most ${config.maxLength} characters.`);
  }

  switch (formatId) {
    case "CODE128":
      if (!PRINTABLE_ASCII.test(input)) return fail("CODE128 accepts printable ASCII only (letters, digits, spaces and punctuation, 0x20–0x7E).");
      return ok(input);

    case "CODE128B":
      if (!PRINTABLE_ASCII.test(input)) return fail("CODE128B accepts printable ASCII only (0x20–0x7E), including lowercase letters.");
      return ok(input);

    case "CODE128A":
      if (!CODE128A_PRINTABLE.test(input)) {
        return fail("CODE128A accepts uppercase A–Z, 0–9, space and punctuation (ASCII 0x20–0x5F). Lowercase characters are not supported.");
      }
      return ok(input);

    case "CODE128C":
      if (!/^[0-9]+$/.test(input)) return fail("CODE128C accepts digits only.");
      if (input.length % 2 !== 0) return fail("CODE128C encodes digit pairs, so enter an even number of digits.");
      return ok(input);

    case "EAN13":
      if (!/^[0-9]+$/.test(input)) return fail("EAN-13 accepts digits only.");
      if (input.length === 12) {
        const digit = ean13CheckDigit(input);
        return ok(input + digit, [`Check digit ${digit} generated automatically from the 12 digits you entered.`]);
      }
      if (input.length === 13) {
        const expected = ean13CheckDigit(input.slice(0, 12));
        return input[12] === expected ? ok(input) : wrongChecksum("EAN-13", expected);
      }
      return fail("EAN-13 requires 12 digits (check digit generated) or 13 digits (check digit verified).");

    case "EAN8":
      if (!/^[0-9]+$/.test(input)) return fail("EAN-8 accepts digits only.");
      if (input.length === 7) {
        const digit = ean8CheckDigit(input);
        return ok(input + digit, [`Check digit ${digit} generated automatically from the 7 digits you entered.`]);
      }
      if (input.length === 8) {
        const expected = ean8CheckDigit(input.slice(0, 7));
        return input[7] === expected ? ok(input) : wrongChecksum("EAN-8", expected);
      }
      return fail("EAN-8 requires 7 digits (check digit generated) or 8 digits (check digit verified).");

    case "UPC":
      if (!/^[0-9]+$/.test(input)) return fail("UPC-A accepts digits only.");
      if (input.length === 11) {
        const digit = upcaCheckDigit(input);
        return ok(input + digit, [`Check digit ${digit} generated automatically from the 11 digits you entered.`]);
      }
      if (input.length === 12) {
        const expected = upcaCheckDigit(input.slice(0, 11));
        return input[11] === expected ? ok(input) : wrongChecksum("UPC-A", expected);
      }
      return fail("UPC-A requires 11 digits (check digit generated) or 12 digits (check digit verified).");

    case "UPCE":
      if (!/^[0-9]+$/.test(input)) return fail("UPC-E accepts digits only.");
      if (input.length === 6) {
        const upcaBase = expandUpceToUpcaBase(input, "0");
        const digit = upcaCheckDigit(upcaBase);
        return ok(input, [
          `Number system 0 assumed and check digit ${digit} generated from the expanded UPC-A ${upcaBase + digit}.`
        ], `0${input}${digit}`);
      }
      if (input.length === 8) {
        if (!/^[01]/.test(input)) return fail("UPC-E number system must be 0 or 1.");
        const upcaBase = expandUpceToUpcaBase(input.slice(1, 7), input[0]);
        const expected = upcaCheckDigit(upcaBase);
        return input[7] === expected ? ok(input) : wrongChecksum("UPC-E", expected);
      }
      return fail("UPC-E requires 6 digits (number system 0 and check digit generated) or 8 digits (check digit verified).");

    case "CODE39": {
      const upper = input.toUpperCase();
      if (!/^[0-9A-Z\-\. \$\/\+\%]+$/.test(upper)) {
        return fail("CODE39 accepts 0–9, A–Z, space and - . $ / + % only.");
      }
      const notes = upper === input ? [] : ["Lowercase letters converted to uppercase as required by CODE39."];
      if (settings.mod43) {
        const check = code39Mod43(upper);
        notes.push(`MOD 43 check character ${check} generated automatically.`);
        return ok(upper + check, notes);
      }
      return ok(upper, notes);
    }

    case "ITF":
      if (!/^[0-9]+$/.test(input)) return fail("ITF accepts digits only.");
      if (input.length % 2 !== 0) return fail("ITF encodes digit pairs, so enter an even number of digits.");
      return ok(input);

    case "ITF14":
      if (!/^[0-9]+$/.test(input)) return fail("ITF-14 accepts digits only.");
      if (input.length === 13) {
        const digit = itf14CheckDigit(input);
        return ok(input + digit, [`Check digit ${digit} generated automatically from the 13 digits you entered.`]);
      }
      if (input.length === 14) {
        const expected = itf14CheckDigit(input.slice(0, 13));
        return input[13] === expected ? ok(input) : wrongChecksum("ITF-14", expected);
      }
      return fail("ITF-14 requires 13 digits (check digit generated) or 14 digits (check digit verified).");

    case "MSI":
      if (!/^[0-9]+$/.test(input)) return fail("MSI accepts digits only.");
      return ok(input);

    case "MSI10": {
      if (!/^[0-9]+$/.test(input)) return fail("MSI10 accepts digits only.");
      const d1 = msiMod10(input);
      return ok(input + d1, [`Mod-10 check digit ${d1} generated automatically.`]);
    }

    case "MSI11": {
      if (!/^[0-9]+$/.test(input)) return fail("MSI11 accepts digits only.");
      const d1 = msiMod11(input);
      return ok(input + d1, [`Mod-11 check digit ${d1} generated automatically.`]);
    }

    case "MSI1010": {
      if (!/^[0-9]+$/.test(input)) return fail("MSI1010 accepts digits only.");
      const d1 = msiMod10(input);
      const d2 = msiMod10(input + d1);
      return ok(input + d1 + d2, [`Two mod-10 check digits ${d1}${d2} generated automatically.`]);
    }

    case "MSI1110": {
      if (!/^[0-9]+$/.test(input)) return fail("MSI1110 accepts digits only.");
      const d1 = msiMod11(input);
      const d2 = msiMod10(input + d1);
      return ok(input + d1 + d2, [`Mod-11 check digit ${d1} and mod-10 check digit ${d2} generated automatically.`]);
    }

    case "pharmacode": {
      if (!/^[0-9]+$/.test(input)) return fail("Pharmacode accepts whole numbers only.");
      const number = Number(input);
      if (number < 3 || number > 131070) return fail("Pharmacode requires a whole number from 3 to 131070.");
      return ok(String(number), number === Number(input) && input.startsWith("0")
        ? ["Leading zeros removed; Pharmacode encodes a numeric value."]
        : []);
    }

    case "codabar": {
      const wrapped = /^[A-D].*[A-D]$/.test(input);
      if (wrapped) {
        if (input.length < 3) return fail("Codabar needs at least one data character between its start and stop characters.");
        const inner = input.slice(1, -1);
        if (!CODABAR_INNER.test(inner)) {
          return fail("Codabar data accepts digits and - $ : . + / between the A–D start and stop characters.");
        }
        return ok(input, ["Start/stop characters supplied by you (A–D)."], inner);
      }
      if (/^[A-D]$|^[A-D][^A-D]*$/.test(input) || /^[^A-D]*[A-D]$/.test(input)) {
        return fail("Codabar requires matching start and stop characters A–D (for example A12345B), or digits only to auto-wrap with A…A.");
      }
      if (!CODABAR_INNER.test(input)) {
        return fail("Codabar accepts digits and - $ : . + /, optionally wrapped in start/stop characters A–D.");
      }
      return ok(`A${input}A`, [`Start and stop character A added automatically (A${input}A).`], input);
    }
  }
}
