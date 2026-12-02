import tanstackEntry from "@tanstack/react-start/server-entry";
import { everyApp } from "@every-app/sdk/server";
import { runJob } from "./server/jobs";
import { tools } from "./tools";

// everyApp() verifies the identity the Gateway sent before any request reaches
// the app (a request from anywhere else is a 401), and serves the tools.
const app = everyApp<Env>(async (request) => tanstackEntry.fetch(request), {
  tools,
});

export default {
  fetch: app.fetch,
  // The JOBS queue: one edit or generation per message. A job records its
  // own failure, so every message is acknowledged.
  async queue(batch: MessageBatch<{ jobId: string }>) {
    for (const message of batch.messages) {
      await runJob(message.body.jobId);
      message.ack();
    }
  },
};
