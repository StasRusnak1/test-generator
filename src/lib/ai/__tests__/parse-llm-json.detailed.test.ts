import { describe, expect, it } from "vitest";
import {
  parseJsonFromLlmOutput,
  parseJsonFromLlmOutputDetailed,
  type ParseOutcome,
} from "@/lib/ai/parse-llm-json";
import { LLM_OUTPUT_FIXTURES } from "./fixtures/llm-outputs";

function fixtureText(id: string): string {
  const fixture = LLM_OUTPUT_FIXTURES.find((f) => f.id === id);
  if (!fixture) {
    throw new Error(`Unknown fixture ${id}`);
  }
  return fixture.text;
}

function detailed(id: string): ParseOutcome {
  return parseJsonFromLlmOutputDetailed(fixtureText(id));
}

describe("parseJsonFromLlmOutputDetailed", () => {
  it("P01 strict object: no recovery, no repairs", () => {
    const r = detailed("P01");
    expect(r).toMatchObject({ ok: true, strict: true, recovery: "none", repairs: [] });
  });

  it("P02 surrounding whitespace: still strict, whitespace repair recorded", () => {
    expect(detailed("P02")).toMatchObject({
      ok: true,
      strict: true,
      recovery: "none",
      repairs: [{ kind: "trimmed_whitespace" }],
    });
  });

  it.each(["P03", "P04", "P05"])("%s fenced object: code_fence recovery, not strict", (id) => {
    const text = fixtureText(id);
    expect(detailed(id)).toMatchObject({
      ok: true,
      strict: false,
      recovery: "code_fence",
      repairs: [{ kind: "extracted_code_fence", detail: `0-${text.length}` }],
    });
  });

  it("P06 prose around object: brace_slice with exact range", () => {
    const text = fixtureText("P06");
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}") + 1;
    expect(detailed("P06")).toMatchObject({
      ok: true,
      strict: false,
      recovery: "brace_slice",
      repairs: [{ kind: "sliced_braces", detail: `${start}-${end}` }],
    });
  });

  it("P07 fence followed by prose: code_fence", () => {
    expect(detailed("P07")).toMatchObject({ ok: true, recovery: "code_fence", strict: false });
  });

  it("P08 invalid fence content falls through to brace_slice", () => {
    expect(detailed("P08")).toMatchObject({ ok: true, recovery: "brace_slice", strict: false });
  });

  it("P09/P10 empty output fails with the empty-response message", () => {
    expect(detailed("P09")).toEqual({
      ok: false,
      errorMessage: "Порожня відповідь моделі",
      repairs: [],
    });
    expect(detailed("P10")).toEqual({
      ok: false,
      errorMessage: "Порожня відповідь моделі",
      repairs: [{ kind: "trimmed_whitespace" }],
    });
  });

  it.each(["P11", "P12", "P13"])("%s unrecoverable output fails with the invalid-JSON message", (id) => {
    expect(detailed(id)).toMatchObject({
      ok: false,
      errorMessage: "Модель повернула некоректний JSON",
    });
  });

  it.each(["P14", "P15"])("%s valid non-object JSON: parsed as-is but not strict", (id) => {
    expect(detailed(id)).toMatchObject({ ok: true, strict: false, recovery: "none" });
  });
});

describe("parseJsonFromLlmOutput wrapper ≡ detailed", () => {
  it.each(LLM_OUTPUT_FIXTURES)("$id", (fixture) => {
    const r = parseJsonFromLlmOutputDetailed(fixture.text);
    if (r.ok) {
      expect(parseJsonFromLlmOutput(fixture.text)).toEqual(r.value);
      return;
    }
    let thrown: unknown;
    try {
      parseJsonFromLlmOutput(fixture.text);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).name).toBe("Error");
    expect((thrown as Error).message).toBe(r.errorMessage);
  });
});
