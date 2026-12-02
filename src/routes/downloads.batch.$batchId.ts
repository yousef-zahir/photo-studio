import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { batchZip } from "@/server/jobs";

// Every result of a finished batch as one zip, for the batch's owner only.
export const Route = createFileRoute("/downloads/batch/$batchId")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const user = await getEveryAppUser(request, env);
        if (!user) return new Response("Unauthorized", { status: 401 });
        const found = await batchZip(user.id, params.batchId);
        if (!found) return new Response("Not found", { status: 404 });
        if (found === "pending") return new Response("The batch is still running", { status: 409 });
        return new Response(found.bytes as Uint8Array<ArrayBuffer>, {
          headers: {
            "content-type": "application/zip",
            "content-disposition": `attachment; filename="${found.name}"`,
          },
        });
      },
    },
  },
});
