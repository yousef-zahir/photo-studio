import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { db } from "@/db";
import { folders, images, users } from "@/db/schema";
import { EXTENSIONS, imageInfo } from "@/server/bytes";

// The library: images and folders, each a member's own. Every query takes
// the Gateway's user id and filters by it.

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1, "Give it a name").max(120);

export const folderInput = z.object({ name }).strict();
export const renameFolderInput = z.object({ id, name }).strict();
export const idInput = z.object({ id }).strict();
export const renameImageInput = z.object({ id, name }).strict();
export const moveImageInput = z.object({ id, folderId: id.nullable() }).strict();
export const listInput = z.object({ folderId: id.optional() }).strict();

/** The member's own row, made the first time they're seen. */
export async function ensureUser(user: { id: string; email: string }) {
  await db
    .insert(users)
    .values({ id: user.id, email: user.email, createdAt: Date.now() })
    .onConflictDoUpdate({ target: users.id, set: { email: user.email } });
}

export const imageColumns = {
  id: images.id,
  name: images.name,
  mime: images.mime,
  width: images.width,
  height: images.height,
  bytes: images.bytes,
  source: images.source,
  folderId: images.folderId,
  parentId: images.parentId,
  createdAt: images.createdAt,
};

export type ImageSummary = Awaited<ReturnType<typeof listImages>>[number];

export function listImages(ownerId: string, folderId?: string) {
  return db
    .select(imageColumns)
    .from(images)
    .where(
      and(
        eq(images.ownerId, ownerId),
        folderId ? eq(images.folderId, folderId) : undefined,
      ),
    )
    .orderBy(desc(images.createdAt), desc(images.id))
    .limit(500);
}

export function listFolders(ownerId: string) {
  return db
    .select({ id: folders.id, name: folders.name })
    .from(folders)
    .where(eq(folders.ownerId, ownerId))
    .orderBy(asc(folders.name));
}

export async function ownedImage(ownerId: string, imageId: string) {
  const [row] = await db
    .select({ ...imageColumns, rootId: images.rootId, r2Key: images.r2Key })
    .from(images)
    .where(and(eq(images.id, imageId), eq(images.ownerId, ownerId)));
  return row ?? null;
}

export async function ownedImages(ownerId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .select({ ...imageColumns, rootId: images.rootId, r2Key: images.r2Key })
    .from(images)
    .where(and(eq(images.ownerId, ownerId), inArray(images.id, ids)));
}

export async function ownedFolder(ownerId: string, folderId: string) {
  const [row] = await db
    .select({ id: folders.id, name: folders.name })
    .from(folders)
    .where(and(eq(folders.id, folderId), eq(folders.ownerId, ownerId)));
  return row ?? null;
}

/** One image with its folder, the image it came from, and its family of versions. */
export async function imageDetail(ownerId: string, imageId: string) {
  const image = await ownedImage(ownerId, imageId);
  if (!image) return null;
  const [folder, parent, versions] = await Promise.all([
    image.folderId ? ownedFolder(ownerId, image.folderId) : null,
    image.parentId ? ownedImage(ownerId, image.parentId) : null,
    db
      .select(imageColumns)
      .from(images)
      .where(and(eq(images.ownerId, ownerId), eq(images.rootId, image.rootId)))
      .orderBy(asc(images.createdAt)),
  ]);
  const { r2Key: _key, rootId: _root, ...shown } = image;
  return {
    image: shown,
    folder,
    parent: parent ? { id: parent.id, name: parent.name } : null,
    versions,
  };
}

/** Stores the bytes and adds the image row. Throws a readable error for anything that isn't a PNG, JPEG or WebP. */
export async function addImage(
  ownerId: string,
  bytes: Uint8Array,
  {
    name,
    source,
    parent,
    folderId = null,
  }: {
    name: string;
    source: string;
    parent?: { id: string; rootId: string } | null;
    folderId?: string | null;
  },
) {
  const row = await prepareImage(ownerId, bytes, { name, source, parent, folderId });
  await db.insert(images).values(row);
  return row;
}

/** Puts the bytes in R2 and returns the row to insert, for callers that batch it with other writes. */
export async function prepareImage(
  ownerId: string,
  bytes: Uint8Array,
  {
    name,
    source,
    parent,
    folderId = null,
  }: {
    name: string;
    source: string;
    parent?: { id: string; rootId: string } | null;
    folderId?: string | null;
  },
): Promise<typeof images.$inferInsert> {
  if (bytes.length > MAX_UPLOAD_BYTES) throw new Error("Larger than 20 MB");
  const info = imageInfo(bytes);
  if (!info) throw new Error("Not a PNG, JPEG or WebP image");
  const imageId = crypto.randomUUID();
  const r2Key = `users/${ownerId}/${imageId}.${EXTENSIONS[info.mime]}`;
  await env.files.put(r2Key, bytes, { httpMetadata: { contentType: info.mime } });
  return {
    id: imageId,
    ownerId,
    folderId,
    parentId: parent?.id ?? null,
    rootId: parent?.rootId ?? imageId,
    name: name.trim().slice(0, 120) || "Untitled",
    mime: info.mime,
    width: info.width,
    height: info.height,
    bytes: bytes.length,
    source,
    r2Key,
    createdAt: Date.now(),
  };
}

export async function renameImage(ownerId: string, input: z.infer<typeof renameImageInput>) {
  const [row] = await db
    .update(images)
    .set({ name: input.name })
    .where(and(eq(images.id, input.id), eq(images.ownerId, ownerId)))
    .returning({ id: images.id });
  return row ?? null;
}

export async function moveImage(ownerId: string, input: z.infer<typeof moveImageInput>) {
  if (input.folderId && !(await ownedFolder(ownerId, input.folderId))) return null;
  const [row] = await db
    .update(images)
    .set({ folderId: input.folderId })
    .where(and(eq(images.id, input.id), eq(images.ownerId, ownerId)))
    .returning({ id: images.id });
  return row ?? null;
}

/** Deletes the row and its file. Versions made from it stay, with no parent. */
export async function deleteImage(ownerId: string, imageId: string) {
  const [row] = await db
    .delete(images)
    .where(and(eq(images.id, imageId), eq(images.ownerId, ownerId)))
    .returning({ id: images.id, r2Key: images.r2Key });
  if (!row) return null;
  await Promise.all([
    env.files.delete(row.r2Key),
    db
      .update(images)
      .set({ parentId: null })
      .where(and(eq(images.ownerId, ownerId), eq(images.parentId, imageId))),
  ]);
  return { id: row.id };
}

export async function createFolder(ownerId: string, input: z.infer<typeof folderInput>) {
  const [row] = await db
    .insert(folders)
    .values({ id: crypto.randomUUID(), ownerId, name: input.name, createdAt: Date.now() })
    .returning({ id: folders.id, name: folders.name });
  return row!;
}

export async function renameFolder(ownerId: string, input: z.infer<typeof renameFolderInput>) {
  const [row] = await db
    .update(folders)
    .set({ name: input.name })
    .where(and(eq(folders.id, input.id), eq(folders.ownerId, ownerId)))
    .returning({ id: folders.id });
  return row ?? null;
}

/** Deletes the folder; its images stay in the library, outside any folder. */
export async function deleteFolder(ownerId: string, folderId: string) {
  if (!(await ownedFolder(ownerId, folderId))) return null;
  await db.batch([
    db
      .update(images)
      .set({ folderId: null })
      .where(and(eq(images.ownerId, ownerId), eq(images.folderId, folderId))),
    db.delete(folders).where(and(eq(folders.id, folderId), eq(folders.ownerId, ownerId))),
  ]);
  return { id: folderId };
}

/** The image's bytes, when the member owns it. */
export async function imageFile(ownerId: string, imageId: string) {
  const image = await ownedImage(ownerId, imageId);
  if (!image) return null;
  const object = await env.files.get(image.r2Key);
  if (!object) return null;
  return { image, object };
}

export async function workspaceUsage() {
  const [row] = await db
    .select({
      images: sql<number>`(SELECT count(*) FROM images)`,
      members: sql<number>`(SELECT count(*) FROM users)`,
      jobs: sql<number>`(SELECT count(*) FROM jobs)`,
      batches: sql<number>`(SELECT count(*) FROM batches)`,
    })
    .from(users)
    .limit(1);
  return row ?? { images: 0, members: 0, jobs: 0, batches: 0 };
}
