import { defineEveryApp } from "@every-app/sdk";

export default defineEveryApp({
  id: "photo-studio",
  name: "Photo Studio",
  description:
    "Keep product photos in a private library and edit them with AI: remove or replace backgrounds, erase and fill, upscale, expand, generate and batch-edit.",
  resources: {
    d1: ["DB"],
    r2: ["files"],
    queues: [{ name: "JOBS", consumer: { maxBatchSize: 1, maxRetries: 0 } }],
  },
  capabilities: {
    replicate: {
      access: "read",
      why: "Runs the image models for background removal, erase and fill, upscaling, expanding and generation.",
    },
  },
  features: {
    "ai-editing": {
      name: "AI editing",
      why: "Background removal and replacement, erase and fill, upscale, expand, generation and batches.",
      capabilities: ["replicate"],
    },
  },
});
