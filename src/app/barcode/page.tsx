import type { Metadata } from "next";
import BarcodeGenerator from "@/components/barcode/BarcodeGenerator";

export const metadata: Metadata = {
  title: "Barcode Generator — pencoder",
  description: "Generate and download validated CODE128, EAN, UPC, CODE39, ITF, MSI, Pharmacode and Codabar barcodes in your browser."
};

export default function BarcodePage() {
  return <BarcodeGenerator />;
}
