import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser, isAdmin } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { workspaceUsage } from "@/server/library";

// Workspace-wide counts, for the organization's owners and admins. Counts
// only: no member's images, names or prompts.
export const Route = createFileRoute("/admin/usage")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await getEveryAppUser(request, env);
        if (!user) return new Response("Unauthorized", { status: 401 });
        if (!isAdmin(user)) return Response.json({ error: "Admins only" }, { status: 403 });
        return Response.json(await workspaceUsage());
      },
    },
  },
});
