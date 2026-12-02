import { createServerFn } from "@tanstack/react-start";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import { z } from "zod";
import * as library from "@/server/library";
import { listImageJobs } from "@/server/jobs";
import { aiReady } from "@/server/replicate";

// The library's server functions. Each runs behind ensureUserMiddleware and
// passes the signed-in member's id to every query.

function notFound(): never {
  throw new Error("Image not found");
}

export const getLibrary = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => library.listInput.parse(data))
  .handler(async ({ data, context: { user } }) => {
    await library.ensureUser(user);
    const [folders, images] = await Promise.all([
      library.listFolders(user.id),
      library.listImages(user.id, data.folderId),
    ]);
    const folder = data.folderId ? (folders.find((f) => f.id === data.folderId) ?? null) : null;
    return { folders, images, folder };
  });

export const getImage = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => library.idInput.parse(data))
  .handler(async ({ data, context: { user } }) => {
    await library.ensureUser(user);
    const detail = await library.imageDetail(user.id, data.id);
    if (!detail) return null;
    const [folders, images, jobs, ready] = await Promise.all([
      library.listFolders(user.id),
      library.listImages(user.id),
      listImageJobs(user.id, data.id),
      aiReady(),
    ]);
    return {
      ...detail,
      folders,
      backgrounds: images.filter((i) => i.id !== data.id).map((i) => ({ id: i.id, name: i.name })),
      jobs,
      aiReady: ready,
    };
  });

/** One file per call, so each upload succeeds or fails on its own. */
export const uploadImage = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error("Expected a form");
    const file = data.get("file");
    if (!(file instanceof File)) throw new Error("Choose a file");
    const folderId = z.string().max(64).optional().parse(data.get("folderId") ?? undefined);
    return { file, folderId: folderId || undefined };
  })
  .handler(async ({ data, context: { user } }) => {
    await library.ensureUser(user);
    if (data.file.size > library.MAX_UPLOAD_BYTES) throw new Error("Larger than 20 MB");
    const folderId =
      data.folderId && (await library.ownedFolder(user.id, data.folderId)) ? data.folderId : null;
    const bytes = new Uint8Array(await data.file.arrayBuffer());
    const image = await library.addImage(user.id, bytes, {
      name: data.file.name.replace(/\.[a-z0-9]+$/i, ""),
      source: "upload",
      folderId,
    });
    return { id: image.id };
  });

export const renameImage = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => library.renameImageInput.parse(data))
  .handler(async ({ data, context: { user } }) => (await library.renameImage(user.id, data)) ?? notFound());

export const moveImage = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => library.moveImageInput.parse(data))
  .handler(async ({ data, context: { user } }) => (await library.moveImage(user.id, data)) ?? notFound());

export const deleteImage = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => library.idInput.parse(data))
  .handler(async ({ data, context: { user } }) => (await library.deleteImage(user.id, data.id)) ?? notFound());

export const createFolder = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => library.folderInput.parse(data))
  .handler(async ({ data, context: { user } }) => {
    await library.ensureUser(user);
    return library.createFolder(user.id, data);
  });

export const renameFolder = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => library.renameFolderInput.parse(data))
  .handler(async ({ data, context: { user } }) => {
    const row = await library.renameFolder(user.id, data);
    if (!row) throw new Error("Folder not found");
    return row;
  });

export const deleteFolder = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => library.idInput.parse(data))
  .handler(async ({ data, context: { user } }) => {
    const row = await library.deleteFolder(user.id, data.id);
    if (!row) throw new Error("Folder not found");
    return row;
  });
