export {
  isUnitOrHeadingLine,
  splitSyllabusIntoChunks,
} from "./chunker.ts";
export {
  analyzeSyllabusCoverage,
  buildMissedSyllabusChunkText,
  type SyllabusCoverageReport,
  type UncoveredSyllabusLine,
} from "./coverage.ts";
export {
  detectSyllabusExtension,
  extractTextFromBuffer,
  MAX_SYLLABUS_FILE_BYTES,
  SyllabusExtractionError,
  type SupportedSyllabusExtension,
} from "./extract-text.ts";
export {
  computeTopicSimilarity,
  DEFAULT_TOPIC_DEDUPE_THRESHOLD,
  extractedTopicSchema,
  extractedUnitSchema,
  mergeSyllabusChunks,
  nonEmptySyllabusExtractionSchema,
  normalizeComparisonKey,
  syllabusExtractionSchema,
  type ExtractedTopic,
  type ExtractedUnit,
  type SyllabusExtraction,
} from "./merge-syllabus.ts";
export { computeSyllabusHash, normalizeSyllabusText } from "./normalize.ts";
export {
  cleanSyllabusLineSpacing,
  parseSyllabusStructure,
  splitTopicCandidatesFromLine,
  type ParsedSyllabusLine,
  type ParsedSyllabusSection,
  type ParsedSyllabusStructure,
  type SyllabusCandidatePhrase,
  type SyllabusLineKind,
} from "./structure.ts";
export {
  analyzePyqInsights,
  cleanQuestionDisplayText,
  computeImportanceFromFrequency,
  computeQuestionHash,
  extractQuestionMarks,
  findSimilarPairsInMemory,
  groupDuplicateAndSimilarQuestions,
  normalizePyqQuestion,
  splitPyqQuestionsHeuristic,
  trigramSimilarity,
  type ExtractedPyqQuestion,
  type MarksDistributionSummary,
  type RepeatedPyqGroup,
  type SimilarPyqPair,
  type StoredPyqQuestionRecord,
  type TopicFrequencyInsight,
} from "./pyq.ts";
