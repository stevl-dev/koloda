import type { AIModel } from "@koloda/ai";
import { describe, expect, it } from "vitest";
import { getDeclaredFileKind, getInputStates, getRefusedKinds } from "./conversation-file-rules";

function model(hasImageInput?: boolean, hasPdfInput?: boolean): AIModel {
  return {
    id: "m",
    name: "m",
    context_length: 0,
    ...(hasImageInput === undefined ? {} : { has_image_input: hasImageInput }),
    ...(hasPdfInput === undefined ? {} : { has_pdf_input: hasPdfInput }),
  };
}

describe("getInputStates", () => {
  it.each([
    { name: "no model selected", modelId: "", selected: undefined, profile: {}, expected: null },
    {
      name: "a model that accepts both",
      modelId: "m",
      selected: model(true, true),
      profile: {},
      expected: { image: "enabled", pdf: "enabled" },
    },
    {
      name: "a model that accepts neither, though the switches name it",
      modelId: "m",
      selected: model(false, false),
      profile: { imageInputModelIds: ["m"], pdfInputModelIds: ["m"] },
      expected: { image: "unsupported", pdf: "unsupported" },
    },
    {
      name: "an unknown model with only the PDF switch on",
      modelId: "m",
      selected: model(),
      profile: { pdfInputModelIds: ["m"] },
      expected: { image: "unknown", pdf: "enabled" },
    },
    {
      name: "a selected model missing from the list",
      modelId: "m",
      selected: undefined,
      profile: {},
      expected: { image: "unknown", pdf: "unknown" },
    },
  ])("$name", ({ modelId, selected, profile, expected }) => {
    expect(getInputStates(modelId, selected, profile)).toEqual(expected);
  });
});

describe("getDeclaredFileKind", () => {
  it.each([
    { name: "a typed image", type: "image/png", file: "a.png", expected: "image" },
    { name: "a PDF by type", type: "application/pdf", file: "a", expected: "pdf" },
    { name: "a PDF by name", type: "", file: "Chapter.PDF", expected: "pdf" },
    { name: "text by type", type: "text/csv", file: "a", expected: "text" },
    { name: "markdown typed as nothing", type: "", file: "notes.md", expected: "text" },
    { name: "a file of no kind", type: "application/msword", file: "a.docx", expected: null },
  ])("$name is $expected", ({ type, file, expected }) => {
    expect(getDeclaredFileKind(type, file)).toBe(expected);
  });
});

describe("getRefusedKinds", () => {
  const sent = ["image/png", "application/pdf", "text/plain"];

  it.each([
    { name: "a model that takes both", inputs: { image: "enabled", pdf: "enabled" } as const, expected: [] },
    {
      name: "a model that takes neither",
      inputs: { image: "unsupported", pdf: "unknown" } as const,
      expected: ["image", "pdf"],
    },
    { name: "no model selected", inputs: null, expected: ["image", "pdf"] },
  ])("refuses the sent kinds $name does not take, never text", ({ inputs, expected }) => {
    expect(getRefusedKinds(sent, inputs)).toEqual(expected);
  });

  it("refuses nothing that was not sent", () => {
    expect(getRefusedKinds(["text/plain"], { image: "unsupported", pdf: "unsupported" })).toEqual([]);
  });
});
