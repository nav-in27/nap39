const HEADING_LINE_REGEX =
  /^(?:#{1,4}\s+.+|(?:unit|module|chapter|section|part|week|block)\s*(?:[-–—:.#]|\d+|[ivxlcdm]+)\b.*|(?:unit|module|chapter)\s+[a-z0-9]+.*|\d+(?:\.\d+)?[.)]\s+[A-Z].+|[IVXLCDM]+[.)]\s+[A-Z].+)$/i;

export function isUnitOrHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 140) {
    return false;
  }
  return HEADING_LINE_REGEX.test(trimmed);
}

function splitOversizedSection(section: string, maxChars: number): string[] {
  const lines = section.split("\n");
  const pieces: string[] = [];
  let buffer = "";

  for (const line of lines) {
    const candidate = buffer ? `${buffer}\n${line}` : line;
    if (candidate.length <= maxChars) {
      buffer = candidate;
      continue;
    }

    if (buffer) {
      pieces.push(buffer.trim());
      buffer = "";
    }

    if (line.length <= maxChars) {
      buffer = line;
    } else {
      for (let i = 0; i < line.length; i += maxChars) {
        pieces.push(line.slice(i, i + maxChars).trim());
      }
    }
  }

  if (buffer.trim()) {
    pieces.push(buffer.trim());
  }

  return pieces.filter(Boolean);
}

/**
 * Splits normalized syllabus text into chunks around `targetChars` (~3000 chars),
 * preferring unit/module/chapter heading boundaries so topics stay grouped in context.
 */
export function splitSyllabusIntoChunks(
  normalizedText: string,
  targetChars = 3000
): string[] {
  const clean = normalizedText.trim();
  if (!clean) {
    return [];
  }

  if (clean.length <= targetChars) {
    return [clean];
  }

  const lines = clean.split("\n");
  const sections: string[] = [];
  let currentLines: string[] = [];

  for (const line of lines) {
    if (isUnitOrHeadingLine(line) && currentLines.length > 0) {
      const joined = currentLines.join("\n").trim();
      if (joined) {
        sections.push(joined);
      }
      currentLines = [line];
    } else {
      currentLines.push(line);
    }
  }

  if (currentLines.length > 0) {
    const joined = currentLines.join("\n").trim();
    if (joined) {
      sections.push(joined);
    }
  }

  const chunks: string[] = [];
  let currentChunk = "";

  for (const section of sections) {
    if (section.length > targetChars) {
      if (currentChunk.trim()) {
        chunks.push(currentChunk.trim());
        currentChunk = "";
      }
      const subPieces = splitOversizedSection(section, targetChars);
      chunks.push(...subPieces);
      continue;
    }

    const candidate = currentChunk
      ? `${currentChunk}\n\n${section}`
      : section;

    if (candidate.length <= targetChars) {
      currentChunk = candidate;
    } else {
      if (currentChunk.trim()) {
        chunks.push(currentChunk.trim());
      }
      currentChunk = section;
    }
  }

  if (currentChunk.trim()) {
    chunks.push(currentChunk.trim());
  }

  return chunks;
}
