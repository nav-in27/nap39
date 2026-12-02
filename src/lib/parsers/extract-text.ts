import mammoth from "mammoth";
import { extractText } from "unpdf";
import { normalizeSyllabusText } from "./normalize.ts";
import { cleanSyllabusLineSpacing } from "./structure.ts";

export const MAX_SYLLABUS_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export type SupportedSyllabusExtension = "pdf" | "docx" | "txt";

export class SyllabusExtractionError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "SyllabusExtractionError";
    this.statusCode = statusCode;
  }
}

export function detectSyllabusExtension(
  fileName: string,
  mimeType?: string
): SupportedSyllabusExtension | null {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".txt")) return "txt";

  if (mimeType === "application/pdf") return "pdf";
  if (
    mimeType ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }
  if (mimeType === "text/plain") return "txt";

  return null;
}

function hasMeaningfulText(text: string): boolean {
  const alnumCount = (text.match(/[A-Za-z0-9]/g) ?? []).length;
  return text.length >= 20 && alnumCount >= 10;
}

function hasPdfSignature(buffer: Uint8Array): boolean {
  const header = new TextDecoder("ascii").decode(buffer.subarray(0, 1024));
  return header.includes("%PDF-");
}

function hasZipDocxSignature(buffer: Uint8Array): boolean {
  return (
    buffer.byteLength >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05)
  );
}

function looksBinaryForTxt(buffer: Uint8Array): boolean {
  if (buffer.byteLength >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) {
    return true; // PE executable ("MZ")
  }
  const sample = buffer.subarray(0, Math.min(2048, buffer.byteLength));
  let nullBytes = 0;
  for (const byte of sample) {
    if (byte === 0) nullBytes += 1;
  }
  return nullBytes > 2;
}

/**
 * Extracts normalized plain text from PDF (`unpdf`), DOCX (`mammoth`), or TXT buffers.
 * Validates file signatures/size bounds and rejects scanned/image-only PDFs cleanly.
 */
export async function extractTextFromBuffer(args: {
  buffer: Uint8Array;
  fileName: string;
  mimeType?: string;
}): Promise<{ text: string; extension: SupportedSyllabusExtension }> {
  if (args.buffer.byteLength === 0) {
    throw new SyllabusExtractionError("Uploaded file is empty.", 400);
  }

  if (args.buffer.byteLength > MAX_SYLLABUS_FILE_BYTES) {
    throw new SyllabusExtractionError(
      "File exceeds the 10 MB size limit.",
      400
    );
  }

  const extension = detectSyllabusExtension(args.fileName, args.mimeType);
  if (!extension) {
    throw new SyllabusExtractionError(
      "Unsupported file format. Please upload a PDF, DOCX, or TXT file.",
      400
    );
  }

  if (extension === "pdf" && !hasPdfSignature(args.buffer)) {
    throw new SyllabusExtractionError(
      "File extension is .pdf but contents do not have a valid PDF signature.",
      400
    );
  }

  if (extension === "docx" && !hasZipDocxSignature(args.buffer)) {
    throw new SyllabusExtractionError(
      "File extension is .docx but contents do not have a valid Word (.docx) archive signature.",
      400
    );
  }

  if (extension === "txt" && looksBinaryForTxt(args.buffer)) {
    throw new SyllabusExtractionError(
      "Uploaded .txt file appears to be binary rather than plain UTF-8 text.",
      400
    );
  }

  let rawText = "";

  if (extension === "txt") {
    rawText = new TextDecoder("utf-8", { fatal: false }).decode(args.buffer);
  } else if (extension === "docx") {
    try {
      const result = await mammoth.extractRawText({
        buffer: Buffer.from(args.buffer),
      });
      rawText = result.value
        .split(/\r?\n/)
        .map((line) => cleanSyllabusLineSpacing(line))
        .join("\n");
    } catch {
      throw new SyllabusExtractionError(
        "Unable to read this DOCX file. Make sure it is a valid Word (.docx) document.",
        422
      );
    }
  } else {
    try {
      const pdfResult = await extractText(new Uint8Array(args.buffer), {
        mergePages: true,
      });
      rawText = pdfResult.text;
    } catch {
      throw new SyllabusExtractionError(
        "Unable to parse this PDF file. Please upload a valid text-based PDF, DOCX, or TXT file.",
        422
      );
    }
  }

  const normalized = normalizeSyllabusText(rawText);

  if (!hasMeaningfulText(normalized)) {
    if (extension === "pdf") {
      throw new SyllabusExtractionError(
        "This PDF has no extractable text layer (it appears to be scanned or image-only). Please upload a text-based PDF, DOCX, or TXT file (OCR is not supported yet).",
        422
      );
    }
    throw new SyllabusExtractionError(
      "No readable syllabus text was found in this file.",
      422
    );
  }

  return { text: normalized, extension };
}
