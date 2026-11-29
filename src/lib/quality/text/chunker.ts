/**
 * sentence-greedy@1 (docs/quality-analysis.md §6.6, §6.6.1).
 * Чанки — суцільні проміжки уривка: text === excerpt.slice(start, end).
 */
export type ChunkerConfig = {
  id: "sentence-greedy";
  version: 1;
  targetChars: number;
  overlapSentences: number;
  maxSentenceChars: number;
  locale: string;
};

export const SENTENCE_GREEDY_V1: ChunkerConfig = {
  id: "sentence-greedy",
  version: 1,
  targetChars: 1000,
  overlapSentences: 1,
  maxSentenceChars: 2000,
  locale: "uk",
};

export type Chunk = { index: number; start: number; end: number; text: string };

type Span = { start: number; end: number };

const WHITESPACE = /\s/;

/** Речення як проміжки уривка без крайових пробілів */
function sentenceSpans(excerpt: string, locale: string): Span[] {
  const segmenter = new Intl.Segmenter(locale, { granularity: "sentence" });
  const spans: Span[] = [];
  for (const { segment, index } of segmenter.segment(excerpt)) {
    const lead = segment.length - segment.trimStart().length;
    const trimmed = segment.trim();
    if (trimmed.length > 0) {
      spans.push({ start: index + lead, end: index + lead + trimmed.length });
    }
  }
  return spans;
}

/** Розбиває задовге речення на останньому пробілі перед лімітом (жорсткий розріз, якщо пробілу немає) */
function splitLongSentence(excerpt: string, span: Span, max: number): Span[] {
  const pieces: Span[] = [];
  let start = span.start;
  while (span.end - start > max) {
    let cut = -1;
    for (let p = start + max; p > start; p--) {
      if (WHITESPACE.test(excerpt[p]!)) {
        cut = p;
        break;
      }
    }
    let pieceEnd = cut === -1 ? start + max : cut;
    let next = pieceEnd;
    while (pieceEnd > start && WHITESPACE.test(excerpt[pieceEnd - 1]!)) {
      pieceEnd--;
    }
    while (next < span.end && WHITESPACE.test(excerpt[next]!)) {
      next++;
    }
    pieces.push({ start, end: pieceEnd });
    start = next;
  }
  if (span.end > start) {
    pieces.push({ start, end: span.end });
  }
  return pieces;
}

export function chunkExcerpt(
  excerpt: string,
  config: ChunkerConfig = SENTENCE_GREEDY_V1,
): Chunk[] {
  const chunks: Chunk[] = [];
  // Кожен чанк містить щонайменше одне нове речення: воно додається одразу при відкритті чанка
  // (правило 3), тому речення, довше за targetChars, все одно утворює власний чанк.
  let current: Span[] = [];

  const emit = (start: number, end: number) => {
    chunks.push({ index: chunks.length, start, end, text: excerpt.slice(start, end) });
  };
  const close = () => {
    emit(current[0]!.start, current[current.length - 1]!.end);
  };

  for (const sentence of sentenceSpans(excerpt, config.locale)) {
    // C3: штучні фрагменти задовгого речення — окремі чанки без перекриття;
    // звичайне перекриття відновлюється з наступного природного речення
    if (sentence.end - sentence.start > config.maxSentenceChars) {
      if (current.length > 0) {
        close();
      }
      for (const piece of splitLongSentence(excerpt, sentence, config.maxSentenceChars)) {
        emit(piece.start, piece.end);
      }
      current = [];
      continue;
    }
    if (current.length === 0) {
      current = [sentence];
      continue;
    }
    const chunkLength = current[current.length - 1]!.end - current[0]!.start;
    const sentenceLength = sentence.end - sentence.start;
    if (chunkLength + sentenceLength <= config.targetChars) {
      current.push(sentence);
      continue;
    }
    close();
    const overlap =
      config.overlapSentences > 0 ? current.slice(-config.overlapSentences) : [];
    current = [...overlap, sentence];
  }

  if (current.length > 0) {
    close();
  }
  return chunks;
}
