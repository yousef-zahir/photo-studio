// The app's tools for AI clients. The Gateway serves them at /mcp and calls
// each with the signed-in user; every query is that user's own.
import { defineTools } from "@every-app/sdk/server";
import { z } from "zod";
import { listFolders, listImages } from "@/server/library";

export const tools = defineTools({
  list_images: {
    description:
      "List the user's images, newest first, with size and what made each one. Optionally only one folder's.",
    risk: "read",
    input: z.object({ folderId: z.string().max(64).optional() }).strict(),
    handler: ({ folderId }, { user }) => listImages(user.id, folderId),
  },
  list_folders: {
    description: "List the user's folders.",
    risk: "read",
    input: z.object({}).strict(),
    handler: (_input, { user }) => listFolders(user.id),
  },
});
