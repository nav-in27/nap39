import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeSyllabusHash,
  extractTextFromBuffer,
  MAX_SYLLABUS_FILE_BYTES,
  mergeSyllabusChunks,
  normalizeSyllabusText,
  splitSyllabusIntoChunks,
  SyllabusExtractionError,
} from "../index.ts";

test("normalizeSyllabusText and computeSyllabusHash produce identical hashes for equivalent formatting", () => {
  const a = normalizeSyllabusText("Unit 1:\t  Operating   Systems\r\n\r\n\r\nScheduling\n");
  const b = normalizeSyllabusText("Unit 1: Operating Systems\n\nScheduling");
  assert.equal(a, b);
  assert.equal(computeSyllabusHash(a), computeSyllabusHash(b));
});

test("splitSyllabusIntoChunks splits on unit boundaries near targetChars", () => {
  const unit1 = `Unit 1: Process Management\n${"Processes and threads scheduling algorithms. ".repeat(45)}`;
  const unit2 = `Unit 2: Memory Management\n${"Virtual memory paging and segmentation tables. ".repeat(45)}`;
  const unit3 = `Unit 3: Storage Systems\n${"Disk scheduling and file allocation tables. ".repeat(45)}`;

  const combined = `${unit1}\n\n${unit2}\n\n${unit3}`;
  const chunks = splitSyllabusIntoChunks(combined, 3000);

  assert.equal(chunks.length >= 2, true);
  assert.match(chunks[0] ?? "", /^Unit 1: Process Management/);
  assert.equal(
    chunks.some((c) => c.startsWith("Unit 2:") || c.includes("\n\nUnit 2:")),
    true
  );
  assert.equal(
    chunks.some((c) => c.startsWith("Unit 3:") || c.includes("\n\nUnit 3:")),
    true
  );
});

test("mergeSyllabusChunks merges matching units and dedupes overlapping topics", () => {
  const merged = mergeSyllabusChunks([
    {
      units: [
        {
          name: "Unit 1: Transformers",
          topics: [
            {
              name: "Self-Attention",
              subtopics: ["QKV Matrices", "Scaling Factor"],
              difficulty: 4,
              importance: 4,
              estimated_minutes: 45,
            },
          ],
        },
      ],
    },
    {
      units: [
        {
          name: "Unit 1 - Transformers",
          topics: [
            {
              name: "Self Attention",
              subtopics: ["Scaling Factor", "Softmax Masking"],
              difficulty: 5,
              importance: 5,
              estimated_minutes: 60,
            },
            {
              name: "Positional Encoding",
              subtopics: ["Sinusoidal Embeddings"],
              difficulty: 3,
              importance: 4,
              estimated_minutes: 30,
            },
          ],
        },
      ],
    },
  ]);

  assert.equal(merged.units.length, 1);
  assert.equal(merged.units[0]?.topics.length, 2);
  const attention = merged.units[0]?.topics[0];
  assert.equal(attention?.difficulty, 5);
  assert.equal(attention?.importance, 5);
  assert.equal(attention?.estimated_minutes, 60);
  assert.deepEqual(attention?.subtopics, [
    "QKV Matrices",
    "Scaling Factor",
    "Softmax Masking",
  ]);
});

test("extractTextFromBuffer extracts TXT and rejects oversized or scanned/empty PDFs", async () => {
  const txt = await extractTextFromBuffer({
    buffer: Buffer.from("Unit 1: Linear Algebra\nEigenvalues and eigenvectors."),
    fileName: "syllabus.txt",
    mimeType: "text/plain",
  });
  assert.equal(txt.extension, "txt");
  assert.match(txt.text, /Eigenvalues/);

  await assert.rejects(
    () =>
      extractTextFromBuffer({
        buffer: new Uint8Array(MAX_SYLLABUS_FILE_BYTES + 1),
        fileName: "huge.txt",
      }),
    (err: unknown) =>
      err instanceof SyllabusExtractionError && err.statusCode === 400
  );

  // Minimal valid blank PDF with 0 text layer
  const blankPdf = Buffer.from(
    "%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF\n"
  );

  await assert.rejects(
    () =>
      extractTextFromBuffer({
        buffer: blankPdf,
        fileName: "scanned.pdf",
        mimeType: "application/pdf",
      }),
    (err: unknown) =>
      err instanceof SyllabusExtractionError &&
      err.statusCode === 422 &&
      /no extractable text layer/i.test(err.message)
  );

  await assert.rejects(
    () =>
      extractTextFromBuffer({
        buffer: Buffer.from("MZ-fake-binary-disguised-as-pdf"),
        fileName: "malware.pdf",
        mimeType: "application/pdf",
      }),
    (err: unknown) =>
      err instanceof SyllabusExtractionError &&
      err.statusCode === 400 &&
      /valid PDF signature/i.test(err.message)
  );
});
