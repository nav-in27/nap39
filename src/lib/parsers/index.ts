export {
  isUnitOrHeadingLine,
  splitSyllabusIntoChunks,
} from "./chunker.ts";
export {
  detectSyllabusExtension,
  extractTextFromBuffer,
  MAX_SYLLABUS_FILE_BYTES,
  SyllabusExtractionError,
  type SupportedSyllabusExtension,
} from "./extract-text.ts";
export {
  extractedTopicSchema,
  extractedUnitSchema,
  mergeSyllabusChunks,
  syllabusExtractionSchema,
  type ExtractedTopic,
  type ExtractedUnit,
  type SyllabusExtraction,
} from "./merge-syllabus.ts";
export { computeSyllabusHash, normalizeSyllabusText } from "./normalize.ts";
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
