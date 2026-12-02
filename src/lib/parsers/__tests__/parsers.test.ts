import assert from "node:assert/strict";
import { test } from "node:test";
import {
  analyzeSyllabusCoverage,
  buildMissedSyllabusChunkText,
  computeSyllabusHash,
  computeTopicSimilarity,
  extractTextFromBuffer,
  MAX_SYLLABUS_FILE_BYTES,
  mergeSyllabusChunks,
  nonEmptySyllabusExtractionSchema,
  normalizeSyllabusText,
  parseSyllabusStructure,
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

test("parseSyllabusStructure accounts for every line and extracts bullet, comma, semicolon, and dash topics across multi-unit syllabi", () => {
  const sampleSyllabus = normalizeSyllabusText(`
Course Code
AGB1302
Course Title
Natural Language Processing

Module I
Introduction 9
Origins and challenges of NLP – Language Modeling: Grammar-based LM, Statistical LM - Regular Expressions, Finite-State Automata
• Tokenization; Minimum Edit Distance; Stemming and Lemmatization

Module II: Word Level Analysis 9
Unsmoothed N-grams, Evaluating N-grams, Smoothing, Interpolation and Backoff
Rule-based tagging; Stochastic tagging; Issues in PoS tagging – Hidden Markov Models

Module III: Syntactic Analysis 9
Context-Free Grammars, Treebanks, Normal Forms – Probabilistic CFG, Probabilistic CYK
Dependency Parsing; Feature structures

Total Hours
27
`);

  const structure = parseSyllabusStructure(sampleSyllabus);
  const nonEmpty = structure.lines.filter((l) => l.kind !== "empty");

  assert.equal(
    nonEmpty.every((l) => ["heading", "metadata", "topic"].includes(l.kind)),
    true
  );
  assert.equal(structure.sections.length, 3);
  assert.equal(structure.sections[0]?.unitName, "Module I: Introduction");
  assert.equal(structure.sections[1]?.unitName, "Module II: Word Level Analysis");
  assert.equal(structure.sections[2]?.unitName, "Module III: Syntactic Analysis");

  const expectedTopics = [
    "Origins and challenges of NLP",
    "Language Modeling",
    "Grammar-based LM",
    "Statistical LM",
    "Regular Expressions",
    "Finite-State Automata",
    "Tokenization",
    "Minimum Edit Distance",
    "Stemming and Lemmatization",
    "Unsmoothed N-grams",
    "Evaluating N-grams",
    "Smoothing",
    "Interpolation and Backoff",
    "Rule-based tagging",
    "Stochastic tagging",
    "Issues in PoS tagging",
    "Hidden Markov Models",
    "Context-Free Grammars",
    "Treebanks",
    "Normal Forms",
    "Probabilistic CFG",
    "Probabilistic CYK",
    "Dependency Parsing",
    "Feature structures",
  ];

  assert.equal(structure.candidatePhrases.length, expectedTopics.length);
  for (const phrase of expectedTopics) {
    assert.equal(
      structure.candidatePhrases.some((c) => c.phrase === phrase),
      true,
      `Expected candidate phrase "${phrase}" to be parsed`
    );
  }
});

test("mergeSyllabusChunks only dedupes near-identical topics (similarity > 0.9) and never merges distinct topics", () => {
  assert.equal(
    computeTopicSimilarity("Self-Attention", "Self Attention") > 0.9,
    true
  );
  assert.equal(
    computeTopicSimilarity("Grammar-based LM", "Statistical LM") <= 0.9,
    true
  );
  assert.equal(
    computeTopicSimilarity("Probabilistic CFG", "Probabilistic CYK") <= 0.9,
    true
  );

  const merged = mergeSyllabusChunks([
    {
      units: [
        {
          name: "Module I: Introduction",
          topics: [
            {
              name: "Grammar-based LM",
              subtopics: [],
              difficulty: 3,
              importance: 4,
              estimated_minutes: 30,
            },
            {
              name: "Probabilistic CFG",
              subtopics: [],
              difficulty: 4,
              importance: 5,
              estimated_minutes: 45,
            },
          ],
        },
      ],
    },
    {
      units: [
        {
          name: "Module I - Introduction",
          topics: [
            {
              name: "Statistical LM",
              subtopics: [],
              difficulty: 3,
              importance: 4,
              estimated_minutes: 30,
            },
            {
              name: "Probabilistic CYK",
              subtopics: [],
              difficulty: 4,
              importance: 5,
              estimated_minutes: 45,
            },
            {
              name: "Grammar based LM",
              subtopics: ["Bigram probability"],
              difficulty: 4,
              importance: 4,
              estimated_minutes: 35,
            },
          ],
        },
      ],
    },
  ]);

  assert.equal(merged.units.length, 1);
  assert.equal(merged.units[0]?.topics.length, 4);
  assert.deepEqual(
    merged.units[0]?.topics.map((t) => t.name),
    [
      "Grammar-based LM",
      "Probabilistic CFG",
      "Statistical LM",
      "Probabilistic CYK",
    ]
  );
});

test("analyzeSyllabusCoverage detects uncovered phrases and second-pass merge hits >= 90% coverage matching expected topic count", () => {
  const sampleSyllabus = normalizeSyllabusText(`
Module I: Introduction
Origins and challenges of NLP – Language Modeling: Grammar-based LM, Statistical LM - Regular Expressions, Finite-State Automata
Tokenization, Minimum Edit Distance, Stemming and Lemmatization

Module II: Word Level Analysis
Unsmoothed N-grams, Smoothing, Interpolation and Backoff – Part-of-Speech Tagging
Issues in PoS tagging – Hidden Markov Models, Maximum Entropy Models
`);

  const mkTopic = (name: string) => ({
    name,
    subtopics: [] as string[],
    difficulty: 3,
    importance: 4,
    estimated_minutes: 30,
  });

  // Pass 1 misses several topics
  const pass1 = {
    units: [
      {
        name: "Module I: Introduction",
        topics: [
          mkTopic("Origins and challenges of NLP"),
          mkTopic("Language Modeling"),
          mkTopic("Grammar-based LM"),
          mkTopic("Statistical LM"),
          mkTopic("Tokenization"),
        ],
      },
      {
        name: "Module II: Word Level Analysis",
        topics: [
          mkTopic("Unsmoothed N-grams"),
          mkTopic("Smoothing"),
          mkTopic("Part-of-Speech Tagging"),
          mkTopic("Hidden Markov Models"),
        ],
      },
    ],
  };

  const pass1Report = analyzeSyllabusCoverage(sampleSyllabus, pass1);
  assert.equal(pass1Report.coveragePercent < 90, true);
  assert.equal(
    pass1Report.uncoveredItems.some((i) => i.phrase === "Finite-State Automata"),
    true
  );
  assert.equal(
    pass1Report.uncoveredItems.some((i) => i.phrase === "Issues in PoS tagging"),
    true
  );

  const missedPrompt = buildMissedSyllabusChunkText(pass1Report.uncoveredLines);
  assert.match(missedPrompt, /Finite-State Automata/);
  assert.match(missedPrompt, /Issues in PoS tagging/);

  // Pass 2 recovers the missed phrases
  const pass2 = {
    units: [
      {
        name: "Module I: Introduction",
        topics: [
          mkTopic("Regular Expressions"),
          mkTopic("Finite-State Automata"),
          mkTopic("Minimum Edit Distance"),
          mkTopic("Stemming and Lemmatization"),
        ],
      },
      {
        name: "Module II: Word Level Analysis",
        topics: [
          mkTopic("Interpolation and Backoff"),
          mkTopic("Issues in PoS tagging"),
          mkTopic("Maximum Entropy Models"),
        ],
      },
    ],
  };

  const merged = mergeSyllabusChunks([pass1, pass2]);
  const finalReport = analyzeSyllabusCoverage(sampleSyllabus, merged);

  assert.equal(finalReport.extractedTopicCount, 16);
  assert.equal(finalReport.coveragePercent, 100);
  assert.equal(finalReport.uncoveredLines.length, 0);

  assert.equal(
    nonEmptySyllabusExtractionSchema.safeParse({ units: [] }).success,
    false
  );
});
