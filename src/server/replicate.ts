import { gatewayRefusal, integrationFetch, integrationStatus } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";

// The image models, run through the Gateway's Replicate capability: the
// Gateway holds the key and adds it to each call.

const API = "https://api.replicate.com/v1";

/** Whether the Gateway would put calls through. */
export async function aiReady(): Promise<boolean> {
  const status = await integrationStatus({ env, provider: "replicate" });
  return status.ready;
}

export class JobError extends Error {}

/** Runs a model and returns each output file's bytes. */
export async function runModel(
  model: string,
  input: Record<string, unknown>,
  orgId: string,
): Promise<Uint8Array[]> {
  const call = integrationFetch({
    env,
    provider: "replicate",
    for: { background: true, organizationId: orgId },
  })!;
  const response = await call(`${API}/models/${model}/predictions`, {
    method: "POST",
    headers: { "content-type": "application/json", prefer: "wait=60" },
    body: JSON.stringify({ input }),
  });
  const refused = await gatewayRefusal(response);
  if (refused) throw new JobError(refused.message || "Replicate isn't set up");
  let prediction = (await response.json().catch(() => null)) as Prediction | null;
  if (!response.ok || !prediction) {
    throw new JobError(detail(prediction) ?? `The model answered ${response.status}`);
  }
  for (let wait = 0; isRunning(prediction) && wait < 100; wait++) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const poll = await call(`${API}/predictions/${prediction.id}`);
    if (await gatewayRefusal(poll)) {
      throw new JobError("The model didn't finish within a minute");
    }
    prediction = (await poll.json()) as Prediction;
  }
  if (prediction.status !== "succeeded") {
    throw new JobError(detail(prediction) ?? `The model ended as ${prediction.status}`);
  }
  const outputs = [prediction.output].flat().filter((o): o is string => typeof o === "string");
  if (outputs.length === 0) throw new JobError("The model returned no image");
  return Promise.all(outputs.map(download));
}

interface Prediction {
  id: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "canceled";
  output?: unknown;
  error?: unknown;
  detail?: unknown;
}

function isRunning(p: Prediction) {
  return p.status === "starting" || p.status === "processing";
}

function detail(p: Prediction | null): string | null {
  const value = p?.error ?? p?.detail;
  return typeof value === "string" && value ? value.slice(0, 300) : null;
}

async function download(output: string): Promise<Uint8Array> {
  if (output.startsWith("data:")) {
    const binary = atob(output.slice(output.indexOf(",") + 1));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  }
  const url = new URL(output);
  if (url.protocol !== "https:") throw new JobError("The model returned an unusable file");
  const response = await fetch(url);
  if (!response.ok) throw new JobError("The model's file couldn't be downloaded");
  return new Uint8Array(await response.arrayBuffer());
}

/** An image as a data URL, the way the models take inputs. */
export function dataUrl(bytes: Uint8Array, mime: string): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}
