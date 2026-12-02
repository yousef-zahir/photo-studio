import { createServerFn } from "@tanstack/react-start";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import * as jobs from "@/server/jobs";
import { batchInput, editInput, generateInput, maskInput } from "@/server/inputs";
import { ensureUser, listImages, listFolders } from "@/server/library";
import { aiReady } from "@/server/replicate";

// Edits, generations and batches. Each checks that AI editing is set up and
// that every image it names is the caller's own.

async function requireAi() {
  if (!(await aiReady())) throw new Error("AI editing isn't set up");
}

function owner(user: { id: string; orgId: string }) {
  return { id: user.id, orgId: user.orgId };
}

function found<T>(value: T | null): T {
  if (value === null) throw new Error("Image not found");
  return value;
}

export const startEdit = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => editInput.parse(data))
  .handler(async ({ data, context: { user } }) => {
    if (data.tool !== "bg_color") await requireAi();
    return found(await jobs.createEdit(owner(user), data));
  });

export const startMaskEdit = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error("Expected a form");
    const mask = data.get("mask");
    if (!(mask instanceof File) || mask.size === 0) throw new Error("Paint over the area first");
    const input = maskInput.parse({
      tool: data.get("tool"),
      imageId: data.get("imageId"),
      prompt: (data.get("prompt") as string | null) || undefined,
    });
    return { input, mask };
  })
  .handler(async ({ data, context: { user } }) => {
    await requireAi();
    const bytes = new Uint8Array(await data.mask.arrayBuffer());
    return found(await jobs.createMaskEdit(owner(user), data.input, bytes));
  });

export const saveComposite = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error("Expected a form");
    const file = data.get("file");
    const imageId = data.get("imageId"), backgroundId = data.get("backgroundId");
    if (!(file instanceof File) || typeof imageId !== "string" || typeof backgroundId !== "string") {
      throw new Error("Pick a background image");
    }
    return { file, imageId, backgroundId };
  })
  .handler(async ({ data, context: { user } }) => {
    const bytes = new Uint8Array(await data.file.arrayBuffer());
    return found(await jobs.saveComposite(owner(user), data, bytes));
  });

export const getGenerations = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(async ({ context: { user } }) => {
    await ensureUser(user);
    const [history, ready] = await Promise.all([jobs.listGenerations(user.id), aiReady()]);
    return { history, aiReady: ready };
  });

export const startGeneration = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => generateInput.parse(data))
  .handler(async ({ data, context: { user } }) => {
    await requireAi();
    return jobs.createGeneration(owner(user), data);
  });

export const getBatches = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(async ({ context: { user } }) => {
    await ensureUser(user);
    const [batches, images, folders, ready] = await Promise.all([
      jobs.listBatches(user.id),
      listImages(user.id),
      listFolders(user.id),
      aiReady(),
    ]);
    return { batches, images, folders, aiReady: ready };
  });

export const getBatch = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => {
    const { id } = data as { id: unknown };
    if (typeof id !== "string" || id.length > 64) throw new Error("Batch not found");
    return { id };
  })
  .handler(({ data, context: { user } }) => jobs.getBatch(user.id, data.id));

export const startBatch = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => batchInput.parse(data))
  .handler(async ({ data, context: { user } }) => {
    await requireAi();
    const batch = await jobs.createBatch(owner(user), data);
    if (!batch) throw new Error("Some of those images or that folder aren't in your library");
    return batch;
  });
