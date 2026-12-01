import { describe, expect, it } from "vitest";
import {
  analyzePyqInsights,
  computeQuestionHash,
  extractQuestionMarks,
  findSimilarPairsInMemory,
  groupDuplicateAndSimilarQuestions,
  normalizePyqQuestion,
  splitPyqQuestionsHeuristic,
  trigramSimilarity,
  type StoredPyqQuestionRecord,
} from "@/lib/parsers";

describe("PYQ normalization, hashing, and heuristic splitting", () => {
  it("normalizes punctuation, question numbering, and marks identically across versions", () => {
    const qA = "Q1. Explain ACID properties in DBMS with examples. [10 Marks]";
    const qB = "Question 4: Explain ACID properties in DBMS with examples! (5M)";

    const normA = normalizePyqQuestion(qA);
    const normB = normalizePyqQuestion(qB);

    expect(normA).toBe("explain acid properties in dbms with examples");
    expect(normA).toBe(normB);
    expect(computeQuestionHash(normA)).toBe(computeQuestionHash(normB));
    expect(extractQuestionMarks(qA)).toBe(10);
    expect(extractQuestionMarks(qB)).toBe(5);
  });

  it("splits numbered exam papers into individual clean questions and filters headers", () => {
    const samplePaper = `
University Examination 2024
Time: 3 Hours
Max Marks: 70
Attempt any five questions.

Q1. Define B+ Tree indexing and explain node splitting with an example. [10 Marks]
Q2. What is two-phase locking? Explain strict 2PL vs deadlock prevention. (8 Marks)
Q3. Differentiate between conflict serializability and view serializability. [6M]
Page 1 of 1
`;

    const questions = splitPyqQuestionsHeuristic(samplePaper);
    expect(questions).toHaveLength(3);
    expect(questions[0].marks).toBe(10);
    expect(questions[0].text).toContain("Define B+ Tree indexing");
    expect(questions[1].marks).toBe(8);
    expect(questions[2].marks).toBe(6);
  });

  it("groups exact duplicates and configurable trigram near-duplicates across 2 papers", () => {
    const paper1Questions: StoredPyqQuestionRecord[] = [
      {
        id: "p1-q1",
        paperId: "paper-2023",
        year: 2023,
        subjectId: "sub-dbms",
        text: "Explain ACID properties in database transactions",
        normalizedHash: computeQuestionHash(
          normalizePyqQuestion("Explain ACID properties in database transactions")
        ),
        topicId: "t-acid",
        marks: 10,
      },
      {
        id: "p1-q2",
        paperId: "paper-2023",
        year: 2023,
        subjectId: "sub-dbms",
        text: "Explain B+ Tree insertion and deletion operations",
        normalizedHash: computeQuestionHash(
          normalizePyqQuestion("Explain B+ Tree insertion and deletion operations")
        ),
        topicId: "t-btree",
        marks: 8,
      },
    ];

    const paper2Questions: StoredPyqQuestionRecord[] = [
      {
        id: "p2-q1",
        paperId: "paper-2024",
        year: 2024,
        subjectId: "sub-dbms",
        text: "Explain ACID properties in database transactions!",
        normalizedHash: computeQuestionHash(
          normalizePyqQuestion("Explain ACID properties in database transactions!")
        ),
        topicId: "t-acid",
        marks: 10,
      },
      {
        id: "p2-q2",
        paperId: "paper-2024",
        year: 2024,
        subjectId: "sub-dbms",
        text: "Explain B+ Tree insertion and node deletion steps",
        normalizedHash: computeQuestionHash(
          normalizePyqQuestion(
            "Explain B+ Tree insertion and node deletion steps"
          )
        ),
        topicId: "t-btree",
        marks: 8,
      },
      {
        id: "p2-q3",
        paperId: "paper-2024",
        year: 2024,
        subjectId: "sub-dbms",
        text: "Define Boyce-Codd Normal Form with decomposition example",
        normalizedHash: computeQuestionHash(
          normalizePyqQuestion(
            "Define Boyce-Codd Normal Form with decomposition example"
          )
        ),
        topicId: "t-norm",
        marks: 6,
      },
    ];

    const allQuestions = [...paper1Questions, ...paper2Questions];
    const sim = trigramSimilarity(
      "Explain B+ Tree insertion and deletion operations",
      "Explain B+ Tree insertion and node deletion steps"
    );
    expect(sim).toBeGreaterThan(0.45);

    const pairs = findSimilarPairsInMemory(allQuestions, 0.45);
    const groups = groupDuplicateAndSimilarQuestions({
      questions: allQuestions,
      similarityPairs: pairs,
      similarityThreshold: 0.45,
      topicNameById: new Map([
        ["t-acid", "ACID & Transactions"],
        ["t-btree", "B+ Tree Indexing"],
        ["t-norm", "Normalization"],
      ]),
    });

    expect(groups).toHaveLength(2);
    const exactGroup = groups.find((g) => g.matchType === "exact");
    const nearGroup = groups.find((g) => g.matchType === "near_duplicate");

    expect(exactGroup?.occurrenceCount).toBe(2);
    expect(exactGroup?.distinctPaperCount).toBe(2);
    expect(exactGroup?.years).toEqual([2024, 2023]);

    expect(nearGroup?.occurrenceCount).toBe(2);
    expect(nearGroup?.distinctPaperCount).toBe(2);
  });

  it("aggregates topic frequency & marks distribution and boosts importance/priority", () => {
    const questions: StoredPyqQuestionRecord[] = [
      {
        id: "q1",
        paperId: "p1",
        year: 2023,
        subjectId: "sub-1",
        text: "ACID properties",
        normalizedHash: "h1",
        topicId: "t-hot",
        marks: 10,
      },
      {
        id: "q2",
        paperId: "p2",
        year: 2024,
        subjectId: "sub-1",
        text: "ACID properties again",
        normalizedHash: "h1",
        topicId: "t-hot",
        marks: 10,
      },
      {
        id: "q3",
        paperId: "p2",
        year: 2024,
        subjectId: "sub-1",
        text: "Conflict serializability",
        normalizedHash: "h2",
        topicId: "t-hot",
        marks: 8,
      },
      {
        id: "q4",
        paperId: "p2",
        year: 2024,
        subjectId: "sub-1",
        text: "ER diagram cardinalities",
        normalizedHash: "h3",
        topicId: "t-rare",
        marks: 5,
      },
    ];

    const insights = analyzePyqInsights({
      topics: [
        {
          id: "t-hot",
          name: "Transactions",
          difficulty: 4,
          importance: 2,
          confidence: 1,
        },
        {
          id: "t-rare",
          name: "ER Modeling",
          difficulty: 2,
          importance: 2,
          confidence: 3,
        },
      ],
      questions,
      repeatedGroups: [],
      subjectExamDate: "2026-05-10",
      todayDate: "2026-05-01",
    });

    const hotInsight = insights.topicFrequencies.find(
      (f) => f.topicId === "t-hot"
    );
    const rareInsight = insights.topicFrequencies.find(
      (f) => f.topicId === "t-rare"
    );

    expect(hotInsight?.questionCount).toBe(3);
    expect(hotInsight?.totalMarks).toBe(28);
    expect(hotInsight?.suggestedImportance).toBe(5);
    expect(hotInsight?.projectedPriorityScore).toBeGreaterThan(
      hotInsight?.currentPriorityScore ?? 0
    );

    expect(rareInsight?.suggestedImportance).toBe(5); // 1/4 = 25% share -> boosted cleanly
    expect(insights.marksDistribution.totalTaggedMarks).toBe(33);
    expect(insights.marksDistribution.byYear.map((y) => y.totalMarks)).toEqual([
      23,
      10,
    ]);
  });
});
