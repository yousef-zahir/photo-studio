import { z } from "zod";

// What each edit, generation and batch accepts. The server checks these, not the page.

export const RATIOS = ["1:1", "4:5", "3:4", "9:16", "16:9"] as const;
const id = z.string().min(1).max(64);
const prompt = z.string().trim().min(1, "Write a prompt").max(500);

export const editInput = z.discriminatedUnion("tool", [
  z.object({ tool: z.literal("remove_bg"), imageId: id }).strict(),
  z
    .object({
      tool: z.literal("bg_color"),
      imageId: id,
      color: z.string().regex(/^#[0-9a-f]{6}$/i, "Pick a colour"),
    })
    .strict(),
  z.object({ tool: z.literal("bg_scene"), imageId: id, prompt }).strict(),
  z
    .object({
      tool: z.literal("upscale"),
      imageId: id,
      factor: z.union([z.literal(2), z.literal(4)], { error: "Upscale by 2 or 4" }),
    })
    .strict(),
  z
    .object({
      tool: z.literal("expand"),
      imageId: id,
      ratio: z.enum(RATIOS).optional(),
      padding: z
        .object({
          top: z.number().int().min(0).max(2048),
          right: z.number().int().min(0).max(2048),
          bottom: z.number().int().min(0).max(2048),
          left: z.number().int().min(0).max(2048),
        })
        .strict()
        .refine((p) => p.top + p.right + p.bottom + p.left > 0, "Add padding to at least one side")
        .optional(),
      prompt: z.string().trim().max(500).optional(),
    })
    .strict()
    .refine((e) => (e.ratio ? 1 : 0) + (e.padding ? 1 : 0) === 1, "Pick a ratio or padding"),
]);

export const maskInput = z
  .object({
    tool: z.enum(["erase", "fill"]),
    imageId: id,
    prompt: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((m) => m.tool === "erase" || !!m.prompt, "Describe what should appear");

export const generateInput = z
  .object({ prompt, ratio: z.enum(RATIOS), count: z.number().int().min(1).max(4) })
  .strict();

export const BATCH_TOOLS = ["remove_bg", "white_bg", "upscale"] as const;
export const batchInput = z
  .object({
    tool: z.enum(BATCH_TOOLS),
    imageIds: z.array(id).max(100).optional(),
    folderId: id.optional(),
  })
  .strict()
  .refine((b) => !!b.folderId !== !!b.imageIds?.length, "Pick images or a folder");

