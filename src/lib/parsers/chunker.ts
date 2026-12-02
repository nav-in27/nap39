import {
  isUnitOrHeadingLine,
  parseSyllabusStructure,
  type ParsedSyllabusSection,
} from "./structure.ts";

export { isUnitOrHeadingLine };

const DEFAULT_CHUNK_TARGET_CHARS = 2500;
const DEFAULT_CHUNK_OVERLAP_CHARS = 200;
const MAX_UNITS_PER_CHUNK = 2;

function extractTrailingOverlap(text: string, overlapChars: number): string {
  if (overlapChars <= 0 || !text.trim()) return "";

  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return "";

  const chosen: string[] = [];
  let charCount = 0;

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!;
    if (chosen.length > 0 && charCount + line.length + 1 > overlapChars) {
      break;
    }
    chosen.unshift(line);
    charCount += line.length + 1;
    if (charCount >= overlapChars) {
      break;
    }
  }

  return chosen.join("\n").trim();
}

function splitOversizedUnit(
  section: ParsedSyllabusSection,
  maxChars: number,
  overlapChars: number
): string[] {
  const lines = section.text.split("\n").filter((l) => l.trim().length > 0);
  const heading = section.headingLine ?? section.unitName;
  const headingPrefix = heading ? `${heading}\n` : "";
  const effectiveLimit = Math.max(400, maxChars - headingPrefix.length - 60);

  const pieces: string[] = [];
  let currentLines: string[] = [];
  let currentLen = 0;

  for (const line of lines) {
    if (heading && line.trim() === heading.trim() && currentLines.length === 0 && pieces.length === 0) {
      continue;
    }

    if (line.length > effectiveLimit) {
      if (currentLines.length > 0) {
        pieces.push(`${headingPrefix}${currentLines.join("\n")}`.trim());
        currentLines = [];
        currentLen = 0;
      }
      for (let i = 0; i < line.length; i += effectiveLimit) {
        pieces.push(`${headingPrefix}${line.slice(i, i + effectiveLimit).trim()}`.trim());
      }
      continue;
    }

    if (currentLen > 0 && currentLen + line.length + 1 > effectiveLimit) {
      const pieceBody = currentLines.join("\n").trim();
      pieces.push(`${headingPrefix}${pieceBody}`.trim());

      const overlap = extractTrailingOverlap(pieceBody, overlapChars);
      currentLines = overlap ? [overlap, line] : [line];
      currentLen = currentLines.join("\n").length;
    } else {
      currentLines.push(line);
      currentLen += line.length + 1;
    }
  }

  if (currentLines.length > 0) {
    pieces.push(`${headingPrefix}${currentLines.join("\n")}`.trim());
  }

  return pieces.filter(Boolean);
}

/**
 * Splits normalized syllabus text into chunks along unit/module/chapter boundaries
 * around `targetChars` (~2500 chars), never cutting a unit mid-way unless a single unit
 * exceeds `targetChars`, and preserving a small contextual overlap across boundaries.
 */
export function splitSyllabusIntoChunks(
  normalizedText: string,
  targetChars = DEFAULT_CHUNK_TARGET_CHARS,
  overlapChars = DEFAULT_CHUNK_OVERLAP_CHARS
): string[] {
  const clean = normalizedText.trim();
  if (!clean) {
    return [];
  }

  const parsed = parseSyllabusStructure(clean);
  const sections = parsed.sections.filter((s) => s.text.trim().length > 0);

  if (sections.length === 0) {
    return clean.length <= targetChars
      ? [clean]
      : splitOversizedUnit(
          {
            unitName: "Syllabus",
            headingLine: null,
            text: clean,
            lines: clean.split("\n"),
            candidateTopics: [],
          },
          targetChars,
          overlapChars
        );
  }

  const rawChunkGroups: { sections: ParsedSyllabusSection[]; body: string }[] = [];
  let currentGroup: ParsedSyllabusSection[] = [];
  let currentBody = "";

  for (const section of sections) {
    const sectionText = section.text.trim();
    if (!sectionText) continue;

    if (sectionText.length > targetChars) {
      if (currentBody.trim()) {
        rawChunkGroups.push({
          sections: currentGroup,
          body: currentBody.trim(),
        });
        currentGroup = [];
        currentBody = "";
      }

      const subPieces = splitOversizedUnit(section, targetChars, overlapChars);
      for (const piece of subPieces) {
        rawChunkGroups.push({ sections: [section], body: piece });
      }
      continue;
    }

    const candidate = currentBody
      ? `${currentBody}\n\n${sectionText}`
      : sectionText;

    const unitCount = currentGroup.filter((s) => s.headingLine !== null).length +
      (section.headingLine !== null ? 1 : 0);

    if (candidate.length <= targetChars && unitCount <= MAX_UNITS_PER_CHUNK) {
      currentGroup.push(section);
      currentBody = candidate;
    } else {
      if (currentBody.trim()) {
        rawChunkGroups.push({
          sections: currentGroup,
          body: currentBody.trim(),
        });
      }
      currentGroup = [section];
      currentBody = sectionText;
    }
  }

  if (currentBody.trim()) {
    rawChunkGroups.push({
      sections: currentGroup,
      body: currentBody.trim(),
    });
  }

  if (rawChunkGroups.length <= 1 || overlapChars <= 0) {
    return rawChunkGroups.map((g) => g.body);
  }

  return rawChunkGroups.map((group, idx) => {
    if (idx === 0) {
      return group.body;
    }

    const prevGroup = rawChunkGroups[idx - 1]!;
    const prevLastUnit =
      prevGroup.sections[prevGroup.sections.length - 1]?.unitName ?? "Previous Unit";
    const overlapSnippet = extractTrailingOverlap(prevGroup.body, overlapChars);

    if (!overlapSnippet || group.body.includes(overlapSnippet)) {
      return group.body;
    }

    return `[Context overlap ONLY from ${prevLastUnit} - do not extract topics from this block]\n${overlapSnippet}\n[/End overlap]\n\n${group.body}`;
  });
}
