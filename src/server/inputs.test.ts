import { describe, expect, it } from "vitest";
import { batchInput, editInput, generateInput, maskInput } from "./inputs";

describe("edit inputs", () => {
  it("upscales by 2 or 4 only", () => {
    expect(editInput.safeParse({ tool: "upscale", imageId: "a", factor: 2 }).success).toBe(true);
    expect(editInput.safeParse({ tool: "upscale", imageId: "a", factor: 4 }).success).toBe(true);
    for (const factor of [1, 3, 8, 2.5]) {
      expect(editInput.safeParse({ tool: "upscale", imageId: "a", factor }).success).toBe(false);
    }
  });

  it("expands to one of the five ratios, or by padding, never both", () => {
    expect(editInput.safeParse({ tool: "expand", imageId: "a", ratio: "16:9" }).success).toBe(true);
    expect(editInput.safeParse({ tool: "expand", imageId: "a", ratio: "2:1" }).success).toBe(false);
    const padding = { top: 0, right: 40, bottom: 0, left: 40 };
    expect(editInput.safeParse({ tool: "expand", imageId: "a", padding }).success).toBe(true);
    expect(editInput.safeParse({ tool: "expand", imageId: "a", padding, ratio: "1:1" }).success).toBe(false);
    expect(
      editInput.safeParse({ tool: "expand", imageId: "a", padding: { top: 0, right: 0, bottom: 0, left: 0 } }).success,
    ).toBe(false);
  });

  it("needs a colour for a colour background and a description for a scene", () => {
    expect(editInput.safeParse({ tool: "bg_color", imageId: "a", color: "#2f6fde" }).success).toBe(true);
    expect(editInput.safeParse({ tool: "bg_color", imageId: "a", color: "blue" }).success).toBe(false);
    expect(editInput.safeParse({ tool: "bg_scene", imageId: "a", prompt: "  " }).success).toBe(false);
  });

  it("fills only with a prompt; erases without one", () => {
    expect(maskInput.safeParse({ tool: "erase", imageId: "a" }).success).toBe(true);
    expect(maskInput.safeParse({ tool: "fill", imageId: "a" }).success).toBe(false);
    expect(maskInput.safeParse({ tool: "fill", imageId: "a", prompt: "a leaf" }).success).toBe(true);
  });
});

describe("generation and batch inputs", () => {
  it("refuses empty prompts and counts outside 1 to 4", () => {
    expect(generateInput.safeParse({ prompt: "  ", ratio: "1:1", count: 1 }).success).toBe(false);
    expect(generateInput.safeParse({ prompt: "a vase", ratio: "1:1", count: 5 }).success).toBe(false);
    expect(generateInput.safeParse({ prompt: "a vase", ratio: "9:16", count: 4 }).success).toBe(true);
  });

  it("takes picked images or a folder, not both or neither", () => {
    expect(batchInput.safeParse({ tool: "remove_bg", imageIds: ["a", "b"] }).success).toBe(true);
    expect(batchInput.safeParse({ tool: "white_bg", folderId: "f" }).success).toBe(true);
    expect(batchInput.safeParse({ tool: "upscale", folderId: "f", imageIds: ["a"] }).success).toBe(false);
    expect(batchInput.safeParse({ tool: "upscale", imageIds: [] }).success).toBe(false);
    expect(batchInput.safeParse({ tool: "erase", imageIds: ["a"] }).success).toBe(false);
  });
});
