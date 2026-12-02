import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { env } from "cloudflare:workers";
import type { z } from "zod";
import type { batchInput, editInput, generateInput, maskInput } from "@/server/inputs";
import { db } from "@/db";
import { batches, images, jobs } from "@/db/schema";
import { EXTENSIONS, imageInfo, onColor, zip, type ImageMime } from "@/server/bytes";
import {
  addImage,
  listFolders,
  listImages,
  ownedFolder,
  ownedImage,
  ownedImages,
  prepareImage,
} from "@/server/library";
import { JobError, dataUrl, runModel } from "@/server/replicate";

// Edits and generations. A job is queued here, run by the queue consumer
// (src/entry.worker.ts), and saves each result as a new image linked to its
// source. Status only moves queued → running → succeeded | failed.

export type JobParams = Record<string, string | number | Record<string, number>>;

type Owner = { id: string; orgId: string };

function newJob(owner: Owner, values: { tool: string; sourceImageId: string | null; params: object; batchId?: string }) {
  return {
    id: crypto.randomUUID(),
    ownerId: owner.id,
    orgId: owner.orgId,
    batchId: values.batchId ?? null,
    sourceImageId: values.sourceImageId,
    tool: values.tool,
    params: JSON.stringify(values.params),
    status: "queued",
    createdAt: Date.now(),
  };
}

export async function createEdit(owner: Owner, input: z.infer<typeof editInput>) {
  const source = await ownedImage(owner.id, input.imageId);
  if (!source) return null;
  const { tool, imageId: _, ...params } = input;
  if (tool === "bg_color" && source.mime !== "image/png") {
    throw new Error("Remove the background first");
  }
  const job = newJob(owner, { tool, sourceImageId: source.id, params });
  await db.insert(jobs).values(job);
  await env.JOBS.send({ jobId: job.id });
  return { id: job.id };
}

export async function createMaskEdit(owner: Owner, input: z.infer<typeof maskInput>, mask: Uint8Array) {
  const source = await ownedImage(owner.id, input.imageId);
  if (!source) return null;
  if (imageInfo(mask)?.mime !== "image/png") throw new Error("Paint over the area first");
  const job = newJob(owner, {
    tool: input.tool,
    sourceImageId: source.id,
    params: input.tool === "fill" ? { prompt: input.prompt } : {},
  });
  await env.files.put(maskKey(owner.id, job.id), mask);
  await db.insert(jobs).values(job);
  await env.JOBS.send({ jobId: job.id });
  return { id: job.id };
}

/** A cutout laid over another library image in the browser, saved as a finished job. */
export async function saveComposite(
  owner: Owner,
  input: { imageId: string; backgroundId: string },
  bytes: Uint8Array,
) {
  const [source, background] = await Promise.all([
    ownedImage(owner.id, input.imageId),
    ownedImage(owner.id, input.backgroundId),
  ]);
  if (!source || !background) return null;
  const image = await addImage(owner.id, bytes, {
    name: `${source.name} (on ${background.name})`,
    source: "bg_image",
    parent: source,
  });
  const job = {
    ...newJob(owner, { tool: "bg_image", sourceImageId: source.id, params: { background: background.name } }),
    status: "succeeded",
    resultIds: JSON.stringify([image.id]),
    finishedAt: Date.now(),
  };
  await db.insert(jobs).values(job);
  return { id: job.id, imageId: image.id };
}

export async function createGeneration(owner: Owner, input: z.infer<typeof generateInput>) {
  const job = newJob(owner, { tool: "generate", sourceImageId: null, params: input });
  await db.insert(jobs).values(job);
  await env.JOBS.send({ jobId: job.id });
  return { id: job.id };
}

export async function createBatch(owner: Owner, input: z.infer<typeof batchInput>) {
  let sources;
  if (input.folderId) {
    if (!(await ownedFolder(owner.id, input.folderId))) return null;
    sources = (await listImages(owner.id, input.folderId)).slice(0, 100);
  } else {
    sources = await ownedImages(owner.id, input.imageIds ?? []);
    if (sources.length !== new Set(input.imageIds).size) return null;
  }
  if (sources.length === 0) throw new Error("There are no images to edit");
  const batchId = crypto.randomUUID();
  const params = input.tool === "upscale" ? { factor: 2 } : {};
  const rows = sources.map((s) => newJob(owner, { tool: input.tool, sourceImageId: s.id, params, batchId }));
  await db.batch([
    db.insert(batches).values({ id: batchId, ownerId: owner.id, tool: input.tool, total: rows.length, createdAt: Date.now() }),
    ...rows.map((row) => db.insert(jobs).values(row)),
  ]);
  await env.JOBS.sendBatch(rows.map((row) => ({ body: { jobId: row.id } })));
  return { id: batchId };
}

const jobColumns = {
  id: jobs.id,
  tool: jobs.tool,
  params: jobs.params,
  status: jobs.status,
  error: jobs.error,
  resultIds: jobs.resultIds,
  sourceImageId: jobs.sourceImageId,
  createdAt: jobs.createdAt,
};

/** Jobs as the pages show them, with only the results that still exist. */
async function shown(ownerId: string, rows: (typeof jobs.$inferSelect | { [K in keyof typeof jobColumns]: (typeof jobs.$inferSelect)[K] })[]) {
  const ids = rows.flatMap((r) => JSON.parse(r.resultIds) as string[]);
  const existing = new Set((await ownedImages(ownerId, ids)).map((i) => i.id));
  return rows.map((r) => ({
    id: r.id,
    tool: r.tool,
    params: JSON.parse(r.params) as JobParams,
    status: r.status as "queued" | "running" | "succeeded" | "failed",
    error: r.error,
    sourceImageId: r.sourceImageId,
    results: (JSON.parse(r.resultIds) as string[]).filter((i) => existing.has(i)),
    createdAt: r.createdAt,
  }));
}

export type JobView = Awaited<ReturnType<typeof shown>>[number];

export async function listImageJobs(ownerId: string, imageId: string) {
  const rows = await db
    .select(jobColumns)
    .from(jobs)
    .where(and(eq(jobs.ownerId, ownerId), eq(jobs.sourceImageId, imageId)))
    .orderBy(desc(jobs.createdAt))
    .limit(20);
  return shown(ownerId, rows);
}

export async function listGenerations(ownerId: string) {
  const rows = await db
    .select(jobColumns)
    .from(jobs)
    .where(and(eq(jobs.ownerId, ownerId), eq(jobs.tool, "generate")))
    .orderBy(desc(jobs.createdAt))
    .limit(50);
  return shown(ownerId, rows);
}

const counts = {
  done: sql<number>`sum(case when ${jobs.status} = 'succeeded' then 1 else 0 end)`,
  failed: sql<number>`sum(case when ${jobs.status} = 'failed' then 1 else 0 end)`,
};

export async function listBatches(ownerId: string) {
  const rows = await db
    .select({ id: batches.id, tool: batches.tool, total: batches.total, createdAt: batches.createdAt })
    .from(batches)
    .where(eq(batches.ownerId, ownerId))
    .orderBy(desc(batches.createdAt))
    .limit(50);
  if (rows.length === 0) return [];
  const tallies = await db
    .select({ batchId: jobs.batchId, ...counts })
    .from(jobs)
    .where(and(eq(jobs.ownerId, ownerId), inArray(jobs.batchId, rows.map((r) => r.id))))
    .groupBy(jobs.batchId);
  return rows.map((row) => {
    const t = tallies.find((x) => x.batchId === row.id);
    const done = Number(t?.done ?? 0), failed = Number(t?.failed ?? 0);
    return { ...row, done, failed, pending: row.total - done - failed };
  });
}

export async function getBatch(ownerId: string, batchId: string) {
  const [batch] = await db
    .select({ id: batches.id, tool: batches.tool, total: batches.total, createdAt: batches.createdAt })
    .from(batches)
    .where(and(eq(batches.id, batchId), eq(batches.ownerId, ownerId)));
  if (!batch) return null;
  const rows = await db
    .select({ ...jobColumns, sourceName: images.name })
    .from(jobs)
    .leftJoin(images, and(eq(images.id, jobs.sourceImageId), eq(images.ownerId, ownerId)))
    .where(and(eq(jobs.ownerId, ownerId), eq(jobs.batchId, batchId)))
    .orderBy(jobs.createdAt, jobs.id);
  const items = (await shown(ownerId, rows)).map((item, i) => ({ ...item, sourceName: rows[i]!.sourceName }));
  const done = items.filter((i) => i.status === "succeeded").length;
  const failed = items.filter((i) => i.status === "failed").length;
  return { batch, items, done, failed, pending: items.length - done - failed };
}

/** Every result of a finished batch as one zip; "pending" while items are still running. */
export async function batchZip(ownerId: string, batchId: string) {
  const found = await getBatch(ownerId, batchId);
  if (!found) return null;
  if (found.pending > 0) return "pending" as const;
  const results = await ownedImages(ownerId, found.items.flatMap((i) => i.results));
  const used = new Set<string>();
  const files = [];
  for (const image of results) {
    const object = await env.files.get(image.r2Key);
    if (!object) continue;
    const ext = EXTENSIONS[image.mime as ImageMime] ?? "png";
    const base = image.name.replace(/[\\/:*?"<>|]+/g, "-");
    let name = `${base}.${ext}`;
    for (let n = 2; used.has(name); n++) name = `${base} ${n}.${ext}`;
    used.add(name);
    files.push({ name, bytes: new Uint8Array(await object.arrayBuffer()) });
  }
  return { name: `batch-${found.batch.createdAt}.zip`, bytes: zip(files) };
}

export { listFolders };

function maskKey(ownerId: string, jobId: string) {
  return `users/${ownerId}/masks/${jobId}.png`;
}

const LABEL_SUFFIX: Record<string, (p: Record<string, unknown>) => string> = {
  remove_bg: () => "cutout",
  white_bg: () => "on white",
  bg_color: (p) => (String(p.color).toLowerCase() === "#ffffff" ? "on white" : `on ${p.color}`),
  bg_scene: () => "new scene",
  erase: () => "erased",
  fill: () => "filled",
  upscale: (p) => `${p.factor}×`,
  expand: () => "expanded",
};

/** The queue consumer's work for one job. */
export async function runJob(jobId: string) {
  const [job] = await db
    .update(jobs)
    .set({ status: "running" })
    .where(and(eq(jobs.id, jobId), eq(jobs.status, "queued")))
    .returning();
  if (!job) return;
  const params = JSON.parse(job.params) as Record<string, unknown>;
  try {
    const source = job.sourceImageId ? await ownedImage(job.ownerId, job.sourceImageId) : null;
    if (job.sourceImageId && !source) throw new JobError("The image was deleted");
    const sourceBytes = source ? await readBytes(source.r2Key) : null;
    const image = source && sourceBytes ? dataUrl(sourceBytes, source.mime) : null;
    const model = (name: string, input: Record<string, unknown>) => runModel(name, input, job.orgId);
    let outputs: Uint8Array[];
    switch (job.tool) {
      case "remove_bg":
        outputs = await model("bria/remove-background", { image });
        break;
      case "white_bg": {
        const [cutout] = await model("bria/remove-background", { image });
        outputs = [await onColor(cutout!, "#ffffff")];
        break;
      }
      case "bg_color":
        outputs = [await onColor(sourceBytes!, String(params.color))];
        break;
      case "bg_scene":
        outputs = await model("bria/generate-background", { image, bg_prompt: params.prompt });
        break;
      case "erase":
      case "fill": {
        const key = maskKey(job.ownerId, job.id);
        const mask = dataUrl(await readBytes(key), "image/png");
        outputs = await model(job.tool === "erase" ? "bria/eraser" : "bria/genfill", {
          image,
          mask,
          ...(job.tool === "fill" ? { prompt: params.prompt } : {}),
        });
        await env.files.delete(key);
        break;
      }
      case "upscale":
        outputs = await model("bria/increase-resolution", { image, desired_increase: params.factor });
        break;
      case "expand": {
        const padding = params.padding as { top: number; right: number; bottom: number; left: number } | undefined;
        const framing = padding
          ? {
              canvas_size: [source!.width + padding.left + padding.right, source!.height + padding.top + padding.bottom],
              original_image_size: [source!.width, source!.height],
              original_image_location: [padding.left, padding.top],
            }
          : { aspect_ratio: params.ratio };
        outputs = await model("bria/expand-image", { image, ...framing, ...(params.prompt ? { prompt: params.prompt } : {}) });
        break;
      }
      case "generate":
        outputs = await model("black-forest-labs/flux-schnell", {
          prompt: params.prompt,
          aspect_ratio: params.ratio,
          num_outputs: params.count,
          output_format: "png",
        });
        break;
      default:
        throw new JobError("Unknown edit");
    }
    const rows = [];
    for (const bytes of outputs) {
      const name = source
        ? `${source.name} (${LABEL_SUFFIX[job.tool]!(params)})`
        : String(params.prompt).slice(0, 60);
      rows.push(
        await prepareImage(job.ownerId, bytes, { name, source: job.tool, parent: source }).catch((error: Error) => {
          throw new JobError(`The model returned an unusable image: ${error.message}`);
        }),
      );
    }
    await db.batch([
      db
        .update(jobs)
        .set({ status: "succeeded", resultIds: JSON.stringify(rows.map((r) => r.id)), finishedAt: Date.now() })
        .where(eq(jobs.id, job.id)),
      ...rows.map((row) => db.insert(images).values(row)),
    ]);
  } catch (error) {
    if (!(error instanceof JobError)) console.error("Job failed", job.id, error);
    const message = error instanceof JobError ? error.message : "Something went wrong while editing";
    await db
      .update(jobs)
      .set({ status: "failed", error: message, finishedAt: Date.now() })
      .where(eq(jobs.id, job.id));
  }
}

async function readBytes(key: string): Promise<Uint8Array> {
  const object = await env.files.get(key);
  if (!object) throw new JobError("The image file is missing");
  return new Uint8Array(await object.arrayBuffer());
}
