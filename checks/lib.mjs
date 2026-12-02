// Shared helpers for the release checks: sample product photos made in code,
// and a local fake of the Gateway's Replicate capability.
import { deflateSync } from "node:zlib";
import { expect } from "/home/user/oss-new/control/runtime/index.mjs";

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** An RGBA PNG painted pixel by pixel. */
export function makePng(width, height, paint) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = paint(x, y);
      raw.set([r, g, b, a], y * (width * 4 + 1) + 1 + x * 4);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A product shot: a soft backdrop with a coloured object in the middle. */
export function productPhoto(width, height, [r, g, b], shape = "round") {
  const cx = width / 2, cy = height / 2;
  return makePng(width, height, (x, y) => {
    const dx = (x - cx) / (width * 0.3), dy = (y - cy) / (height * 0.32);
    const inside = shape === "round" ? dx * dx + dy * dy < 1 : Math.abs(dx) < 0.9 && Math.abs(dy) < 1;
    if (inside) {
      const light = 1 - 0.35 * ((x - cx + width * 0.3) / (width * 0.6));
      return [r * light, g * light, b * light].map(Math.round);
    }
    const shade = 236 - Math.round((y / height) * 24);
    return [shade, shade - 4, shade - 10];
  });
}

export const file = (name, buffer) => ({ name, mimeType: "image/png", buffer });

/** Poll until `check` returns without throwing. */
export async function eventually(check, timeout = 20000) {
  const end = Date.now() + timeout;
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() > end) throw error;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
}

/** Reloads the page until the locator shows the text. */
export async function reloadUntil(page, locator, text, timeout = 30000) {
  await eventually(async () => {
    await page.reload();
    await expect(locator).toContainText(text, { timeout: 1500 });
  }, timeout);
}

// The fake Gateway: answers the Replicate capability's status and model
// calls like Replicate's synchronous API does, with generated PNGs as data
// URLs. A source 99 pixels wide fails background removal, to prove a failed
// item keeps its reason and doesn't stop the rest.
const FAKE_GATEWAY = `
const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
function chunk(type, data) { const t = [...type].map((c) => c.charCodeAt(0)); const body = new Uint8Array([...t, ...data]); return [...u32(data.length), ...body, ...u32(crc(body))]; }
async function deflate(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer()); }
async function png(w, h, paint) {
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(paint(x, y, w, h), y * (w * 4 + 1) + 1 + x * 4);
  const ihdr = [...u32(w), ...u32(h), 8, 6, 0, 0, 0];
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...chunk("IHDR", ihdr), ...chunk("IDAT", await deflate(raw)), ...chunk("IEND", [])]);
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return "data:image/png;base64," + btoa(s);
}
function size(dataUrl) {
  const bin = atob(String(dataUrl).split(",")[1] ?? "");
  const at = (i) => bin.charCodeAt(i);
  return { w: ((at(16) << 24) | (at(17) << 16) | (at(18) << 8) | at(19)) >>> 0, h: ((at(20) << 24) | (at(21) << 16) | (at(22) << 8) | at(23)) >>> 0 };
}
const subject = (x, y, w, h) => { const dx = (x - w / 2) / (w * 0.3), dy = (y - h / 2) / (h * 0.32); return dx * dx + dy * dy < 1; };
const cutout = (x, y, w, h) => subject(x, y, w, h) ? [196, 120, 72, 255] : [0, 0, 0, 0];
const scene = (x, y, w, h) => subject(x, y, w, h) ? [196, 120, 72, 255] : [120 + Math.round(60 * y / h), 160, 140 + Math.round(40 * x / w), 255];
const photo = (x, y, w, h) => subject(x, y, w, h) ? [70, 110, 170, 255] : [230 - Math.round(30 * y / h), 222, 210, 255];
const calls = [];
export default { async fetch(request) {
  const url = new URL(request.url);
  if (url.pathname === "/__calls") return Response.json(calls);
  if (url.pathname === "/api/integrations/replicate") return Response.json({ requested: true, configured: true, ready: true });
  const match = url.pathname.match(/^\\/api\\/integrations\\/replicate\\/api\\.replicate\\.com\\/v1\\/models\\/([^/]+\\/[^/]+)\\/predictions$/);
  if (request.method !== "POST" || !match) {
    return Response.json({ code: "capability_not_requested" }, { status: 403, headers: { "x-everyapp-error": "capability_not_requested" } });
  }
  const model = match[1];
  const { input } = await request.json();
  calls.push({ model, input: Object.fromEntries(Object.entries(input).map(([k, v]) => [k, typeof v === "string" && v.startsWith("data:") ? "data" : v])) });
  const done = (output) => Response.json({ id: crypto.randomUUID(), status: "succeeded", output });
  const src = input.image ? size(input.image) : null;
  switch (model) {
    case "bria/remove-background":
      if (src.w === 99) return Response.json({ id: crypto.randomUUID(), status: "failed", error: "No subject found in the image" });
      return done(await png(src.w, src.h, cutout));
    case "bria/generate-background": return done([await png(src.w, src.h, scene)]);
    case "bria/eraser":
    case "bria/genfill":
      if (!input.mask) return Response.json({ detail: "mask is required" }, { status: 422 });
      return done(await png(src.w, src.h, photo));
    case "bria/increase-resolution": return done(await png(src.w * input.desired_increase, src.h * input.desired_increase, photo));
    case "bria/expand-image": {
      let w = src.w, h = src.h;
      if (input.canvas_size) [w, h] = input.canvas_size;
      else { const [a, b] = input.aspect_ratio.split(":").map(Number); if (a / b > src.w / src.h) w = Math.round(src.h * a / b); else h = Math.round(src.w * b / a); }
      return done(await png(w, h, photo));
    }
    case "black-forest-labs/flux-schnell": {
      const [a, b] = input.aspect_ratio.split(":").map(Number);
      const outs = []; for (let i = 0; i < input.num_outputs; i++) outs.push(await png(Math.round(64 * a / Math.min(a, b)), Math.round(64 * b / Math.min(a, b)), photo));
      return done(outs);
    }
  }
  return Response.json({ detail: "Unknown model" }, { status: 404 });
} };`;

/** startRuntime options that put the fake Gateway behind EVERY_APP_GATEWAY. */
export const withFakeReplicate = {
  bindings: { EVERY_APP_GATEWAY: { type: "worker", worker: "fake-gateway" } },
  workers: [
    {
      config: {
        name: "fake-gateway",
        compatibilityDate: "2025-09-01",
        manifest: { mainModule: "gateway.mjs", modules: { "gateway.mjs": { type: "esm", contents: FAKE_GATEWAY } } },
      },
    },
  ],
};
