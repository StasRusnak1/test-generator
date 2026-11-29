export const DOCUMENT_TEXT_MAX_CHARS = 120_000;

export function prepareDocumentTextForAi(raw: string): {
  text: string;
  wasTruncated: boolean;
} {
  if (!raw) {
    return { text: "", wasTruncated: false };
  }

  let t = raw.replace(/\u0000/g, "").replace(/\uFEFF/g, "");
  t = t.replace(/\r\n?/g, "\n");
  t = t
    .split("\n")
    .map((line) => line.replace(/[\t ]{2,}/g, " ").trimEnd())
    .join("\n");
  t = t.replace(/\n{3,}/g, "\n\n").trim();

  const wasTruncated = t.length > DOCUMENT_TEXT_MAX_CHARS;
  if (wasTruncated) {
    t = t.slice(0, DOCUMENT_TEXT_MAX_CHARS);
  }

  return { text: t, wasTruncated };
}
