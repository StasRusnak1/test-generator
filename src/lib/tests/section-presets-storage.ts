const STORAGE_KEY = "tg_section_presets_v1";

function parseList(raw: string | null): string[] {
  if (!raw) {
    return [];
  }
  try {
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) {
      return [];
    }
    return arr
      .filter((x): x is string => typeof x === "string")
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function readSectionPresets(): string[] {
  if (typeof window === "undefined") {
    return [];
  }
  const list = parseList(localStorage.getItem(STORAGE_KEY));
  return [...new Set(list)].sort((a, b) => a.localeCompare(b, "uk"));
}

export function writeSectionPresets(names: string[]): void {
  if (typeof window === "undefined") {
    return;
  }
  const next = [...new Set(names.map((s) => s.trim()).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b, "uk"),
  );
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export function addSectionPreset(name: string): string[] {
  const t = name.trim();
  if (!t) {
    return readSectionPresets();
  }
  const cur = readSectionPresets();
  const next = [...new Set([...cur, t])].sort((a, b) =>
    a.localeCompare(b, "uk"),
  );
  writeSectionPresets(next);
  return next;
}

export function removeSectionPreset(name: string): string[] {
  const t = name.trim();
  const next = readSectionPresets().filter((s) => s !== t);
  writeSectionPresets(next);
  return next;
}
