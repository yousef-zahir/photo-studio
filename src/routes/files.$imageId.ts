import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { EXTENSIONS, type ImageMime } from "@/server/bytes";
import { imageFile } from "@/server/library";

// An image's bytes, for its owner only. `?download=1` saves it as a file.
export const Route = createFileRoute("/files/$imageId")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const user = await getEveryAppUser(request, env);
        if (!user) return new Response("Unauthorized", { status: 401 });
        const found = await imageFile(user.id, params.imageId);
        if (!found) return new Response("Not found", { status: 404 });
        const headers = new Headers({
          "content-type": found.image.mime,
          "cache-control": "private, max-age=3600",
          "x-content-type-options": "nosniff",
        });
        if (new URL(request.url).searchParams.has("download")) {
          const name = `${found.image.name}.${EXTENSIONS[found.image.mime as ImageMime] ?? "png"}`;
          headers.set("content-disposition", `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
        }
        return new Response(found.object.body, { headers });
      },
    },
  },
});
