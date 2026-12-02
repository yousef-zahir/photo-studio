import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { crc32, decodePng, imageInfo, onColor, zip } from "./bytes";

function png(width: number, height: number, rgba: number[]): Uint8Array {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = y % 2 ? 2 : 1;
    let prev = [0, 0, 0, 0];
    for (let x = 0; x < width; x++) {
      const at = y * (width * 4 + 1) + 1 + x * 4;
      for (let c = 0; c < 4; c++) {
        const value = rgba[c]!;
        // Filter 1 subtracts the left pixel; filter 2 the one above (the same colour).
        raw[at + c] = (y % 2 ? (y > 0 ? 0 : value) : value - prev[c]!) & 0xff;
      }
      prev = rgba;
    }
  }
  const chunk = (type: string, body: Buffer) => {
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, "ascii");
    body.copy(out, 8);
    out.writeUInt32BE(crc32(out, 4, 8 + body.length), 8 + body.length);
    return out;
  };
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

describe("imageInfo", () => {
  it("reads a PNG's size and refuses what isn't an image", () => {
    expect(imageInfo(png(7, 5, [0, 0, 0, 255]))).toEqual({ mime: "image/png", width: 7, height: 5 });
    expect(imageInfo(new TextEncoder().encode("not an image at all, just text"))).toBeNull();
  });

  it("reads a JPEG's frame size", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 30, 0, 40, 3, 0, 0, 0]);
    expect(imageInfo(jpeg)).toEqual({ mime: "image/jpeg", width: 40, height: 30 });
  });
});

describe("onColor", () => {
  it("lays a half-transparent cutout over the colour", async () => {
    const out = await onColor(png(4, 3, [200, 100, 0, 128]), "#ffffff");
    const decoded = await decodePng(out);
    expect([decoded.width, decoded.height]).toEqual([4, 3]);
    expect([...decoded.pixels.subarray(0, 4)]).toEqual([227, 177, 127, 255]);
    expect([...decoded.pixels.subarray(44, 48)]).toEqual([227, 177, 127, 255]);
  });
});

describe("zip", () => {
  it("writes each file whole with its name", () => {
    const bytes = zip([{ name: "a.png", bytes: new Uint8Array([1, 2, 3]) }]);
    const text = new TextDecoder("latin1").decode(bytes);
    expect(text.startsWith("PK")).toBe(true);
    expect(text).toContain("a.png");
    expect(bytes.length).toBe(30 + 5 + 3 + 46 + 5 + 22);
  });
});
