export type SyllabusLineKind = "empty" | "heading" | "metadata" | "topic";

export interface ParsedSyllabusLine {
  lineNumber: number;
  text: string;
  kind: SyllabusLineKind;
  unitName: string | null;
  candidates: string[];
}

export interface ParsedSyllabusSection {
  unitName: string;
  headingLine: string | null;
  text: string;
  lines: string[];
  candidateTopics: string[];
}

export interface SyllabusCandidatePhrase {
  phrase: string;
  unitName: string;
  lineNumber: number;
  sourceLine: string;
}

export interface ParsedSyllabusStructure {
  lines: ParsedSyllabusLine[];
  sections: ParsedSyllabusSection[];
  candidatePhrases: SyllabusCandidatePhrase[];
}

const STANDALONE_UNIT_REGEX =
  /^#{0,4}\s*((?:unit|module|chapter|section|part|block|week)\s*(?:[-–—:.#]|\s)*\s*(?:\d+|[ivxlcdm]+))\s*[:.\-–—]?\s*$/i;

const SINGLE_LINE_HEADING_REGEX =
  /^(?:#{1,4}\s+.+|(?:unit|module|chapter|section|part|block|week)\s*(?:[-–—:.#]|\d+|[ivxlcdm]+)\b.*|(?:unit|module|chapter)\s+[a-z0-9]+.*|\d+(?:\.\d+)?[.)]\s+[A-Z].+|[IVXLCDM]+[.)]\s+[A-Z].+)$/i;

const METADATA_HEADER_LABELS = new Set([
  "course code",
  "course title",
  "sem",
  "semester",
  "category",
  "periods/week",
  "c",
  "l",
  "t",
  "p",
  "s",
  "pre-requisite",
  "prerequisite",
  "course type",
  "leaning level",
  "learning level",
  "course objectives",
  "course outcomes",
  "co number",
  "max btl",
  "syllabus",
  "guided self-study topics",
  "self-study topics",
  "total hours",
  "learning resources",
  "text books",
  "textbooks",
  "reference books",
  "references",
  "theory",
  "pc",
]);

const GENERIC_PREFIX_LABELS = new Set([
  "resources",
  "topics",
  "subtopics",
  "contents",
  "key topics",
  "guided self-study topics",
  "self-study topics",
  "module overview",
]);

/**
 * Cleans punctuation spacing and DOCX run concatenations without dropping terms.
 */
export function cleanSyllabusLineSpacing(line: string): string {
  return line
    .replace(/([,;])([A-Za-z])/g, "$1 $2")
    .replace(/(?<!https?):([A-Za-z])/g, ": $1")
    .replace(/(\))([–—-])([A-Za-z])/g, "$1 $2 $3")
    .replace(/\b(BNC)(NLTK)\b/g, "$1 $2")
    .replace(/([a-z]{6,})([A-Z][a-z]{2,})/g, "$1 $2")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function stripTrailingHourMarks(text: string): string {
  return text.replace(/\s+\d{1,2}(?:\/\d{1,2})?\s*$/, "").trim();
}

function looksLikeBookCitation(line: string): boolean {
  const lower = line.toLowerCase();
  const hasPublisherOrEdition =
    /\b(edition|publication|publications|press|isbn|pearson|chapman|crc|bpb|springer|wiley|cambridge|oxford|mit press|mcgraw)\b/i.test(
      lower
    );
  const hasYear = /\b(?:19|20)\d{2}\b/.test(line);
  return hasPublisherOrEdition || (hasYear && /,/.test(line));
}

function isStandaloneCodeOrNumber(line: string): boolean {
  const trimmed = line.trim();
  if (/^\d{1,3}(?:\/\d{1,2})?\.?$/.test(trimmed)) return true;
  if (/^[A-Z]{2,5}\d{2,5}[A-Z]?$/i.test(trimmed)) return true;
  if (/^BTL\d$/i.test(trimmed)) return true;
  if (/^CO\d$/i.test(trimmed)) return true;
  if (/^[IVX]{1,4}$/.test(trimmed)) return true;
  if (/^(?:L|T|P|S|C|PC)$/i.test(trimmed)) return true;
  return false;
}

function isOutcomeOrObjectiveLine(line: string): boolean {
  const lower = line.toLowerCase().trim();
  return (
    lower.startsWith("upon completion of the course") ||
    lower.startsWith("this course covers the fundamentals") ||
    lower.startsWith("co number") ||
    /^co\d+\b/i.test(lower)
  );
}

/**
 * Returns true if a single line represents an explicit unit/module/chapter heading.
 */
export function isUnitOrHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 140) {
    return false;
  }
  if (looksLikeBookCitation(trimmed)) {
    return false;
  }
  if (/^\d+\.\s*$/.test(trimmed)) {
    return false;
  }
  return SINGLE_LINE_HEADING_REGEX.test(trimmed);
}

/**
 * Splits a bullet, semicolon, dash, or comma separated syllabus line into granular topic candidates.
 */
export function splitTopicCandidatesFromLine(rawLine: string): string[] {
  const cleaned = cleanSyllabusLineSpacing(rawLine)
    .replace(/^(?:[•◦▪▫●○►▸*-]+|\([a-z0-9]{1,3}\)|[a-z0-9]{1,2}\))\s+/i, "")
    .trim();

  if (!cleaned) return [];

  // Split first by semicolons, bullets, spaced dashes, and inline colon-labeled clauses
  const majorSegments = cleaned
    .split(/\s*[;•◦▪]\s*|\s+[–—-]\s+|,\s+(?=[A-Za-z][A-Za-z0-9._ -]{1,24}:)/)
    .map((seg) => seg.replace(/^[–—,-]+\s*/, "").replace(/[.,;–—-]+$/, "").trim())
    .filter(Boolean);

  const candidates: string[] = [];

  for (const segment of majorSegments) {
    // Handle colon-introduced lists (e.g. "Language Modeling: Grammar-based LM, Statistical LM")
    const colonIdx = segment.indexOf(":");
    if (colonIdx > 1 && colonIdx < segment.length - 1) {
      const left = segment.slice(0, colonIdx).trim();
      const right = segment.slice(colonIdx + 1).trim();
      const leftLower = left.toLowerCase();

      if (!GENERIC_PREFIX_LABELS.has(leftLower) && left.length <= 80) {
        candidates.push(left);
      }

      const rightParts = splitTopLevelCommas(right);
      if (rightParts.length > 0) {
        candidates.push(...rightParts);
      } else if (right) {
        candidates.push(right);
      }
      continue;
    }

    candidates.push(...splitTopLevelCommas(segment));
  }

  return Array.from(
    new Set(
      candidates
        .map((c) => c.replace(/^[-–—,.:;\s]+|[-–—,.;:\s]+$/g, "").trim())
        .filter((c) => c.length >= 2 && /[A-Za-z]/.test(c))
    )
  );
}

function splitTopLevelCommas(text: string): string[] {
  const parts: string[] = [];
  let current = "";
  let parenDepth = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(") parenDepth += 1;
    else if (ch === ")" && parenDepth > 0) parenDepth -= 1;

    if (ch === "," && parenDepth === 0) {
      const piece = current.trim();
      if (piece) parts.push(piece);
      current = "";
    } else {
      current += ch;
    }
  }

  if (current.trim()) {
    parts.push(current.trim());
  }

  return parts;
}

function isPureMetadataLine(
  line: string,
  prevNonEmpty: string | null,
  inBibliography: boolean,
  seenFirstUnit: boolean
): boolean {
  const trimmed = line.trim();
  const normalizedLabel = trimmed.replace(/:$/, "").toLowerCase();

  if (METADATA_HEADER_LABELS.has(normalizedLabel)) {
    return true;
  }

  if (isStandaloneCodeOrNumber(trimmed)) {
    return true;
  }

  if (looksLikeBookCitation(trimmed)) {
    return true;
  }

  if (!seenFirstUnit && isOutcomeOrObjectiveLine(trimmed)) {
    return true;
  }

  if (!seenFirstUnit) {
    // Course overview table/fields before any Module/Unit heading
    if (
      prevNonEmpty &&
      /^(course objectives|course outcomes|pre-requisite|learning level|leaning level|course title|course code|sem|semester|category)/i.test(
        prevNonEmpty.trim()
      )
    ) {
      return true;
    }
    if (
      /^[A-Z][A-Za-z& ]+$/.test(trimmed) &&
      trimmed.split(/\s+/).length <= 5 &&
      prevNonEmpty &&
      (METADATA_HEADER_LABELS.has(
        prevNonEmpty.trim().replace(/:$/, "").toLowerCase()
      ) ||
        isStandaloneCodeOrNumber(prevNonEmpty.trim()))
    ) {
      return true;
    }
    if (/^(Understand|Demonstrate|Implement|Design|Compare)\b/.test(trimmed)) {
      return true;
    }
  }

  if (inBibliography && /^\d+\.\s*$/.test(trimmed)) {
    return true;
  }

  return false;
}

/**
 * Parses normalized syllabus text line-by-line into units, metadata lines,
 * and regex-split candidate topic phrases so every line is accounted for.
 */
export function parseSyllabusStructure(
  normalizedText: string
): ParsedSyllabusStructure {
  const rawLines = normalizedText.split("\n");
  const parsedLines: ParsedSyllabusLine[] = [];
  const sections: ParsedSyllabusSection[] = [];
  const candidatePhrases: SyllabusCandidatePhrase[] = [];
  const seenPhraseKeys = new Set<string>();

  let currentUnitName = "General Topics";
  let currentHeadingLine: string | null = null;
  let currentSectionLines: string[] = [];
  let currentSectionCandidates: string[] = [];

  let seenFirstUnit = false;
  let inBibliography = false;
  let lastNonEmpty: string | null = null;

  function flushSection() {
    if (currentSectionLines.length === 0) return;
    const text = currentSectionLines.join("\n").trim();
    if (!text) return;
    sections.push({
      unitName: currentUnitName,
      headingLine: currentHeadingLine,
      text,
      lines: [...currentSectionLines],
      candidateTopics: [...currentSectionCandidates],
    });
  }

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i] ?? "";
    const lineNumber = i + 1;
    const trimmed = rawLine.trim();

    if (!trimmed) {
      parsedLines.push({
        lineNumber,
        text: "",
        kind: "empty",
        unitName: seenFirstUnit ? currentUnitName : null,
        candidates: [],
      });
      continue;
    }

    const lowerLabel = trimmed.replace(/:$/, "").toLowerCase();
    if (lowerLabel === "text books" || lowerLabel === "textbooks" || lowerLabel === "reference books") {
      inBibliography = true;
    } else if (
      inBibliography &&
      !looksLikeBookCitation(trimmed) &&
      !/^\d+\.?$/.test(trimmed) &&
      !/^(learning resources|references):?$/i.test(trimmed)
    ) {
      // Syllabus topic breakdown resumed after reference list
      inBibliography = false;
    }

    // 1. Check 2-line unit heading (e.g., "Module I" followed by "Introduction 9")
    const standaloneMatch = trimmed.match(STANDALONE_UNIT_REGEX);
    if (standaloneMatch) {
      let nextIdx = i + 1;
      while (nextIdx < rawLines.length && !rawLines[nextIdx].trim()) {
        nextIdx++;
      }

      const nextLine = nextIdx < rawLines.length ? rawLines[nextIdx].trim() : "";
      const nextCleanTitle = nextLine ? stripTrailingHourMarks(nextLine) : "";
      const nextIsShortTitle =
        Boolean(nextCleanTitle) &&
        nextCleanTitle.length <= 90 &&
        !isUnitOrHeadingLine(nextLine) &&
        !isStandaloneCodeOrNumber(nextCleanTitle) &&
        nextCleanTitle.split(",").length <= 2 &&
        !/[;•◦▪]|\s[–—-]\s/.test(nextCleanTitle);

      flushSection();
      seenFirstUnit = true;
      inBibliography = false;

      const unitPrefix = standaloneMatch[1].replace(/\s+/g, " ").trim();
      const combinedHeading = nextIsShortTitle
        ? `${unitPrefix}: ${nextCleanTitle}`
        : unitPrefix;

      currentUnitName = combinedHeading;
      currentHeadingLine = combinedHeading;
      currentSectionLines = [combinedHeading];
      currentSectionCandidates = [];

      parsedLines.push({
        lineNumber,
        text: rawLine,
        kind: "heading",
        unitName: currentUnitName,
        candidates: [],
      });

      if (nextIsShortTitle) {
        for (let skip = i + 1; skip < nextIdx; skip++) {
          parsedLines.push({
            lineNumber: skip + 1,
            text: "",
            kind: "empty",
            unitName: currentUnitName,
            candidates: [],
          });
        }
        parsedLines.push({
          lineNumber: nextIdx + 1,
          text: rawLines[nextIdx] ?? "",
          kind: "heading",
          unitName: currentUnitName,
          candidates: [],
        });
        i = nextIdx;
      }

      lastNonEmpty = combinedHeading;
      continue;
    }

    // 2. Check single-line unit/module/chapter heading (excluding book citation numbering)
    if (!inBibliography && isUnitOrHeadingLine(trimmed)) {
      flushSection();
      seenFirstUnit = true;
      const cleanedHeading = stripTrailingHourMarks(trimmed);
      currentUnitName = cleanedHeading;
      currentHeadingLine = cleanedHeading;
      currentSectionLines = [cleanedHeading];
      currentSectionCandidates = [];

      parsedLines.push({
        lineNumber,
        text: rawLine,
        kind: "heading",
        unitName: currentUnitName,
        candidates: [],
      });
      lastNonEmpty = trimmed;
      continue;
    }

    // 3. Account for metadata / boilerplate lines cleanly
    if (isPureMetadataLine(trimmed, lastNonEmpty, inBibliography, seenFirstUnit)) {
      parsedLines.push({
        lineNumber,
        text: rawLine,
        kind: "metadata",
        unitName: seenFirstUnit ? currentUnitName : null,
        candidates: [],
      });
      lastNonEmpty = trimmed;
      continue;
    }

    // 4. Content topic line: regex-extract candidate topics and attach to current section
    const candidates = splitTopicCandidatesFromLine(trimmed);
    const cleanedDisplay = cleanSyllabusLineSpacing(trimmed);

    if (!seenFirstUnit && candidates.length === 0) {
      parsedLines.push({
        lineNumber,
        text: rawLine,
        kind: "metadata",
        unitName: null,
        candidates: [],
      });
      lastNonEmpty = trimmed;
      continue;
    }

    currentSectionLines.push(cleanedDisplay);
    currentSectionCandidates.push(...candidates);

    parsedLines.push({
      lineNumber,
      text: rawLine,
      kind: "topic",
      unitName: currentUnitName,
      candidates,
    });

    for (const phrase of candidates) {
      const dedupeKey = `${currentUnitName.toLowerCase()}::${phrase.toLowerCase()}`;
      if (!seenPhraseKeys.has(dedupeKey)) {
        seenPhraseKeys.add(dedupeKey);
        candidatePhrases.push({
          phrase,
          unitName: currentUnitName,
          lineNumber,
          sourceLine: cleanedDisplay,
        });
      }
    }

    lastNonEmpty = trimmed;
  }

  flushSection();

  return {
    lines: parsedLines,
    sections,
    candidatePhrases,
  };
}
