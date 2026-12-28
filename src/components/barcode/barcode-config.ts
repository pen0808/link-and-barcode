export type BarcodeFormatId =
  | "CODE128"
  | "CODE128A"
  | "CODE128B"
  | "CODE128C"
  | "EAN13"
  | "EAN8"
  | "UPC"
  | "UPCE"
  | "CODE39"
  | "ITF"
  | "ITF14"
  | "MSI"
  | "MSI10"
  | "MSI11"
  | "MSI1010"
  | "MSI1110"
  | "pharmacode"
  | "codabar";

export type BarcodeCategory = "CODE128" | "Retail & GS1" | "Industrial" | "MSI" | "Specialist";

export type ChecksumKind =
  | "none"
  | "ean13"
  | "ean8"
  | "upca"
  | "upce"
  | "itf14"
  | "msi10"
  | "msi11"
  | "msi1010"
  | "msi1110"
  | "mod43";

export interface BarcodeFormatConfig {
  id: BarcodeFormatId;
  label: string;
  category: BarcodeCategory;
  /** Exact identifier supported by the installed JsBarcode version. */
  jsBarcodeFormat: string;
  description: string;
  requirements: string;
  example: string;
  placeholder: string;
  inputMode: "text" | "numeric";
  minLength: number;
  maxLength: number;
  checksum: ChecksumKind;
  /** False when the symbology defines its own guard-bar text layout. */
  supportsTextAlign: boolean;
  /** True for GS1 retail codes whose numbers are not officially registered product IDs. */
  retailCode?: boolean;
}

/**
 * All identifiers below are verified against the installed JsBarcode 3.12.x
 * barcode registry (src/barcodes/index.js). "UPC" is JsBarcode's UPC-A encoder.
 * MSI checksum variants are rendered with the "MSI" encoder so the check digits
 * computed here are not appended a second time by the library.
 */
export const BARCODE_FORMATS: BarcodeFormatConfig[] = [
  {
    id: "CODE128", label: "CODE128 (Auto)", category: "CODE128", jsBarcodeFormat: "CODE128",
    description: "High-density linear barcode that automatically picks the best CODE128 subset for your data. Includes a built-in modulus-103 check symbol.",
    requirements: "1–80 printable ASCII characters (letters, numbers, spaces and punctuation).",
    example: "LF-2026-001", placeholder: "e.g. LF-2026-001", inputMode: "text",
    minLength: 1, maxLength: 80, checksum: "none", supportsTextAlign: true
  },
  {
    id: "CODE128A", label: "CODE128A", category: "CODE128", jsBarcodeFormat: "CODE128A",
    description: "CODE128 Code Set A for uppercase letters, digits, punctuation and ASCII control characters.",
    requirements: "1–80 uppercase ASCII characters (0x20–0x5F): A–Z, 0–9, space and punctuation. Lowercase and control codes are not available from text input.",
    example: "INVOICE-1042", placeholder: "e.g. INVOICE-1042", inputMode: "text",
    minLength: 1, maxLength: 80, checksum: "none", supportsTextAlign: true
  },
  {
    id: "CODE128B", label: "CODE128B", category: "CODE128", jsBarcodeFormat: "CODE128B",
    description: "CODE128 Code Set B for mixed-case text, digits and punctuation. The most common CODE128 subset for general use.",
    requirements: "1–80 printable ASCII characters (0x20–0x7E), including lowercase letters.",
    example: "pencoder-QR-9", placeholder: "e.g. pencoder-QR-9", inputMode: "text",
    minLength: 1, maxLength: 80, checksum: "none", supportsTextAlign: true
  },
  {
    id: "CODE128C", label: "CODE128C", category: "CODE128", jsBarcodeFormat: "CODE128C",
    description: "CODE128 Code Set C packs two digits per symbol for compact numeric-only barcodes, often used for GS1-128 data.",
    requirements: "An even number of digits (2–40); no letters, spaces or symbols.",
    example: "12345678", placeholder: "e.g. 12345678", inputMode: "numeric",
    minLength: 2, maxLength: 40, checksum: "none", supportsTextAlign: true
  },
  {
    id: "EAN13", label: "EAN-13", category: "Retail & GS1", jsBarcodeFormat: "EAN13",
    description: "13-digit international retail product code. Enter 12 digits and the check digit is calculated, or enter all 13 digits to verify it.",
    requirements: "12 or 13 digits with a valid EAN-13 mod-10 check digit.",
    example: "5901234123457", placeholder: "e.g. 5901234123457", inputMode: "numeric",
    minLength: 12, maxLength: 13, checksum: "ean13", supportsTextAlign: false, retailCode: true
  },
  {
    id: "EAN8", label: "EAN-8", category: "Retail & GS1", jsBarcodeFormat: "EAN8",
    description: "Compact 8-digit EAN code for small retail packages. Enter 7 digits for automatic check digit generation.",
    requirements: "7 or 8 digits with a valid EAN-8 mod-10 check digit.",
    example: "96385074", placeholder: "e.g. 96385074", inputMode: "numeric",
    minLength: 7, maxLength: 8, checksum: "ean8", supportsTextAlign: false, retailCode: true
  },
  {
    id: "UPC", label: "UPC-A", category: "Retail & GS1", jsBarcodeFormat: "UPC",
    description: "12-digit North American retail product code. Enter 11 digits to generate the check digit, or all 12 to verify it.",
    requirements: "11 or 12 digits with a valid UPC-A mod-10 check digit.",
    example: "036000291452", placeholder: "e.g. 036000291452", inputMode: "numeric",
    minLength: 11, maxLength: 12, checksum: "upca", supportsTextAlign: false, retailCode: true
  },
  {
    id: "UPCE", label: "UPC-E", category: "Retail & GS1", jsBarcodeFormat: "UPCE",
    description: "Zero-suppressed 6-digit UPC for small packages. Expands to a UPC-A equivalent to derive the check digit.",
    requirements: "6 digits (number system 0 assumed) or 8 digits: number system 0/1 + 6 digits + valid check digit.",
    example: "01234565", placeholder: "e.g. 01234565", inputMode: "numeric",
    minLength: 6, maxLength: 8, checksum: "upce", supportsTextAlign: false, retailCode: true
  },
  {
    id: "CODE39", label: "CODE39", category: "Industrial", jsBarcodeFormat: "CODE39",
    description: "Widely used alphanumeric barcode with self-wrapping start/stop asterisks. Optionally adds a MOD 43 check character.",
    requirements: "1–48 characters: 0–9, A–Z, space, - . $ / + %. Lowercase letters are converted to uppercase.",
    example: "LF-CODE39", placeholder: "e.g. LF-CODE39", inputMode: "text",
    minLength: 1, maxLength: 48, checksum: "mod43", supportsTextAlign: true
  },
  {
    id: "ITF", label: "ITF (Interleaved 2 of 5)", category: "Industrial", jsBarcodeFormat: "ITF",
    description: "Compact numeric-only barcode for cartons and warehousing. Encodes digit pairs with no built-in check digit.",
    requirements: "An even number of digits (2–40); use ITF-14 if you need a check digit.",
    example: "12345678", placeholder: "e.g. 12345678", inputMode: "numeric",
    minLength: 2, maxLength: 40, checksum: "none", supportsTextAlign: true
  },
  {
    id: "ITF14", label: "ITF-14", category: "Retail & GS1", jsBarcodeFormat: "ITF14",
    description: "14-digit Interleaved 2 of 5 with a mod-10 check digit, used for shipping containers and outer cartons (often with a bearers border).",
    requirements: "13 or 14 digits with a valid ITF-14 mod-10 check digit.",
    example: "10012345678902", placeholder: "e.g. 10012345678902", inputMode: "numeric",
    minLength: 13, maxLength: 14, checksum: "itf14", supportsTextAlign: true, retailCode: true
  },
  {
    id: "MSI", label: "MSI", category: "MSI", jsBarcodeFormat: "MSI",
    description: "Basic numeric MSI barcode without check digits, commonly used for inventory and library labels.",
    requirements: "1–20 digits.",
    example: "123456", placeholder: "e.g. 123456", inputMode: "numeric",
    minLength: 1, maxLength: 20, checksum: "none", supportsTextAlign: true
  },
  {
    id: "MSI10", label: "MSI10 (Mod 10)", category: "MSI", jsBarcodeFormat: "MSI",
    description: "MSI with one automatically generated mod-10 check digit.",
    requirements: "1–20 base digits; one mod-10 check digit is generated for you.",
    example: "123456", placeholder: "e.g. 123456", inputMode: "numeric",
    minLength: 1, maxLength: 20, checksum: "msi10", supportsTextAlign: true
  },
  {
    id: "MSI11", label: "MSI11 (Mod 11)", category: "MSI", jsBarcodeFormat: "MSI",
    description: "MSI with one mod-11 check digit (raw 10/11 values are encoded as 0/1 to keep a single digit).",
    requirements: "1–20 base digits; one mod-11 check digit is generated for you.",
    example: "123456", placeholder: "e.g. 123456", inputMode: "numeric",
    minLength: 1, maxLength: 20, checksum: "msi11", supportsTextAlign: true
  },
  {
    id: "MSI1010", label: "MSI1010 (Double Mod 10)", category: "MSI", jsBarcodeFormat: "MSI",
    description: "MSI with two successive mod-10 check digits for higher data integrity.",
    requirements: "1–20 base digits; two mod-10 check digits are generated for you.",
    example: "123456", placeholder: "e.g. 123456", inputMode: "numeric",
    minLength: 1, maxLength: 20, checksum: "msi1010", supportsTextAlign: true
  },
  {
    id: "MSI1110", label: "MSI1110 (Mod 11 + Mod 10)", category: "MSI", jsBarcodeFormat: "MSI",
    description: "MSI with a mod-11 check digit followed by a mod-10 check digit.",
    requirements: "1–20 base digits; mod-11 then mod-10 check digits are generated for you.",
    example: "123456", placeholder: "e.g. 123456", inputMode: "numeric",
    minLength: 1, maxLength: 20, checksum: "msi1110", supportsTextAlign: true
  },
  {
    id: "pharmacode", label: "Pharmacode", category: "Specialist", jsBarcodeFormat: "pharmacode",
    description: "Laetus Pharmacode used on pharmaceutical packaging; encodes an integer from 3 to 131070 without a checksum.",
    requirements: "Whole number from 3 to 131070.",
    example: "12345", placeholder: "e.g. 12345", inputMode: "numeric",
    minLength: 1, maxLength: 6, checksum: "none", supportsTextAlign: true
  },
  {
    id: "codabar", label: "Codabar", category: "Specialist", jsBarcodeFormat: "codabar",
    description: "Numeric barcode with A–D start/stop characters, common in blood banks, libraries and courier labels.",
    requirements: "Start and stop characters A–D surrounding digits or - $ : . + /. Digits-only input is automatically wrapped with A…A.",
    example: "A123456789B", placeholder: "e.g. A123456789B", inputMode: "text",
    minLength: 1, maxLength: 48, checksum: "none", supportsTextAlign: true
  }
];

export const BARCODE_FORMAT_MAP: Record<BarcodeFormatId, BarcodeFormatConfig> =
  Object.fromEntries(BARCODE_FORMATS.map((f) => [f.id, f])) as Record<BarcodeFormatId, BarcodeFormatConfig>;

export interface BarcodeSettings {
  /** Module (narrow bar) width in px, passed as JsBarcode "width". */
  moduleWidth: number;
  /** Bar height in px. */
  height: number;
  /** Target overall output width in px (scaled proportionally, no distortion). */
  outputWidth: number;
  foreground: string;
  background: string;
  displayValue: boolean;
  fontSize: number;
  textAlign: "left" | "center" | "right";
  margin: number;
  textMargin: number;
  mod43: boolean;
}

export const DEFAULT_SETTINGS: BarcodeSettings = {
  moduleWidth: 2,
  height: 70,
  outputWidth: 600,
  foreground: "#111111",
  background: "#ffffff",
  displayValue: true,
  fontSize: 16,
  textAlign: "center",
  margin: 10,
  textMargin: 6,
  mod43: false
};
