// Every retained feature's main path, through the browser and the file routes.
import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { eventually, file, productPhoto, reloadUntil, withFakeReplicate } from "./lib.mjs";

const runtime = await startRuntime(withFakeReplicate);
const imageId = (page) => new URL(page.url()).pathname.split("/").pop();

async function paintMask(page) {
  const canvas = page.getByTestId("mask-canvas");
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 6 });
  await page.mouse.up();
}

// Waits for the newest job to be the one just started, and done.
async function waitForJob(page, description) {
  await eventually(async () => {
    const newest = page.getByTestId("job-row").first();
    await expect(newest).toContainText(description, { timeout: 1500 });
    await expect(newest.getByTestId("job-status")).toHaveText("Done", { timeout: 1500 });
  }, 30000);
}

try {
  const context = await runtime.context("owner");
  const page = await context.newPage();

  // F001: an empty library, folders, uploads.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
  await runtime.assertBackLink(page);
  await expect(page.getByTestId("library-empty")).toBeVisible();

  for (const name of ["Spring catalog", "Old shots"]) {
    await page.getByTestId("new-folder").click();
    await page.getByTestId("folder-name").fill(name);
    await page.getByTestId("folder-save").click();
    await expect(page.getByTestId("folder-link").filter({ hasText: name })).toBeVisible();
  }
  await page.getByRole("button", { name: "Folder options for Old shots" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByTestId("folder-name").fill("Retired shots");
  await page.getByTestId("folder-save").click();
  await expect(page.getByTestId("folder-link").filter({ hasText: "Retired shots" })).toBeVisible();
  await page.getByRole("button", { name: "Folder options for Retired shots" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByTestId("confirm-delete-folder").click();
  await expect(page.getByTestId("folder-link").filter({ hasText: "Retired shots" })).toHaveCount(0);

  await page.getByTestId("upload-input").setInputFiles([
    file("ceramic-mug.png", productPhoto(160, 120, [196, 120, 72])),
    file("linen-tote.png", productPhoto(200, 200, [214, 196, 160], "square")),
    file("desk-lamp.png", productPhoto(99, 140, [52, 92, 70])),
  ]);
  await expect(page.getByTestId("image-card")).toHaveCount(3);
  await expect(page.getByTestId("image-card").first()).toContainText("desk-lamp");
  await expect(page.getByTestId("image-card").last()).toContainText("ceramic-mug");

  await page.getByTestId("upload-input").setInputFiles([
    { name: "price-list.txt", mimeType: "text/plain", buffer: Buffer.from("not an image") },
  ]);
  await expect(page.getByTestId("upload-error")).toContainText("price-list.txt");
  await expect(page.getByTestId("image-card")).toHaveCount(3);

  // The viewer: size, source, rename, move, download.
  await page.getByTestId("image-card").filter({ hasText: "ceramic-mug" }).click();
  await expect(page.getByTestId("image-dimensions")).toHaveText("160 × 120");
  await expect(page.getByTestId("image-source")).toContainText("Uploaded");
  const mugId = imageId(page);
  await page.getByTestId("rename-image").click();
  await page.getByTestId("image-name").fill("Ceramic mug, front");
  await page.getByTestId("image-name-save").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ceramic mug, front");
  await page.getByTestId("move-folder").selectOption({ label: "Spring catalog" });
  await expect(page.getByTestId("image-folder")).toHaveText("Spring catalog");
  const download = await page.getByTestId("download-image").getAttribute("href");
  expect(download).toBe(`/files/${mugId}?download=1`);
  const bytes = await runtime.fetch(download, { role: "owner" });
  expect(bytes.status).toBe(200);
  expect(bytes.headers.get("content-type")).toBe("image/png");
  expect(bytes.headers.get("content-disposition")).toContain("attachment");

  // F002: background removal, then each replacement.
  await page.getByRole("tab", { name: "Background" }).click();
  await page.getByTestId("remove-background").click();
  await waitForJob(page, "Remove background");
  await page.getByTestId("job-row").first().getByTestId("job-result").first().click();
  await expect(page.getByTestId("image-source")).toContainText("Background removed");
  await expect(page.getByTestId("image-parent")).toHaveText("Ceramic mug, front");
  await expect(page.getByTestId("version-link")).toHaveCount(2);
  const cutoutUrl = page.url();

  await page.getByRole("tab", { name: "Background" }).click();
  await page.getByTestId("background-white").click();
  await waitForJob(page, "White background");
  await page.getByTestId("background-color").fill("#2f6fde");
  await page.getByTestId("background-color-apply").click();
  await waitForJob(page, "#2f6fde");
  await page.getByTestId("background-scene").fill("on a marble counter by a sunny window");
  await page.getByTestId("background-scene-apply").click();
  await waitForJob(page, "on a marble counter by a sunny window");
  await page.getByTestId("background-image").selectOption({ label: "linen-tote" });
  await page.getByTestId("background-image-apply").click();
  await waitForJob(page, "Background: linen-tote");
  await expect(page.getByTestId("job-row").getByTestId("job-status")).toHaveText(["Done", "Done", "Done", "Done"]);
  await page.getByTestId("job-row").first().getByTestId("job-result").first().click();
  await expect(page.getByTestId("image-dimensions")).toHaveText("160 × 120");
  await expect(page.getByTestId("version-link")).toHaveCount(6);
  await page.goto(cutoutUrl);

  // F003: eraser and fill on the original.
  await page.goto(`/images/${mugId}`);
  await page.getByRole("tab", { name: "Erase & fill" }).click();
  await page.getByTestId("erase").click();
  await expect(page.getByTestId("mask-error")).toContainText("Paint over");
  await page.getByTestId("brush-size").fill("40");
  await paintMask(page);
  await paintMask(page);
  await page.getByTestId("undo-stroke").click();
  await page.getByTestId("clear-strokes").click();
  await page.getByTestId("erase").click();
  await expect(page.getByTestId("mask-error")).toContainText("Paint over");
  await paintMask(page);
  await page.getByTestId("erase").click();
  await waitForJob(page, "Erase");
  await page.getByTestId("fill").click();
  await expect(page.getByTestId("mask-error")).toContainText("Describe");
  await page.getByTestId("fill-prompt").fill("a sprig of eucalyptus");
  await page.getByTestId("fill").click();
  await waitForJob(page, "a sprig of eucalyptus");
  await expect(page.getByTestId("job-row").first()).toContainText("a sprig of eucalyptus");

  // F004: upscale with the output size shown first.
  await page.getByRole("tab", { name: "Upscale" }).click();
  await page.getByRole("radio", { name: "4×" }).click();
  await expect(page.getByTestId("upscale-size")).toHaveText("640 × 480");
  await page.getByRole("radio", { name: "2×" }).click();
  await expect(page.getByTestId("upscale-size")).toHaveText("320 × 240");
  await page.getByTestId("upscale").click();
  await waitForJob(page, "Upscale 2×");
  await page.getByTestId("job-row").first().getByTestId("job-result").first().click();
  await expect(page.getByTestId("image-dimensions")).toHaveText("320 × 240");

  // F005: expand to 16:9, and by padding.
  await page.goto(`/images/${mugId}`);
  await page.getByRole("tab", { name: "Expand" }).click();
  await page.getByTestId("expand-ratio").selectOption("16:9");
  await page.getByTestId("expand-prompt").fill("continue the kitchen counter");
  await page.getByTestId("expand").click();
  await waitForJob(page, "Expand to 16:9");
  await page.getByTestId("job-row").first().getByTestId("job-result").first().click();
  await expect(page.getByTestId("image-dimensions")).toHaveText("213 × 120");
  await page.goto(`/images/${mugId}`);
  await page.getByRole("tab", { name: "Expand" }).click();
  await page.getByRole("radio", { name: "Padding" }).click();
  await page.getByLabel("Left").check();
  await page.getByLabel("Right").check();
  await page.getByTestId("expand-padding").fill("40");
  await page.getByTestId("expand").click();
  await waitForJob(page, "Expand with padding");
  await page.getByTestId("job-row").first().getByTestId("job-result").first().click();
  await expect(page.getByTestId("image-dimensions")).toHaveText("240 × 120");

  // F006: generation, history and reuse.
  await page.getByRole("link", { name: "Generate" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Generate" })).toBeVisible();
  await expect(page.getByTestId("history-empty")).toBeVisible();
  await page.getByTestId("generate").click();
  await expect(page.getByTestId("prompt-error")).toBeVisible();
  const prompt = "a stoneware teapot on folded linen, soft morning light";
  await page.getByTestId("prompt").fill(prompt);
  await page.getByTestId("aspect-ratio").selectOption("4:5");
  await page.getByTestId("count").selectOption("2");
  await page.getByTestId("generate").click();
  await reloadUntil(page, page.getByTestId("history-row").first().getByTestId("job-status"), "Done");
  await expect(page.getByTestId("history-row").first()).toContainText(prompt);
  await expect(page.getByTestId("history-row").first().getByTestId("job-result")).toHaveCount(2);
  await page.getByTestId("prompt").fill("");
  await page.getByTestId("reuse-prompt").first().click();
  await expect(page.getByTestId("prompt")).toHaveValue(prompt);
  await page.getByTestId("history-row").first().getByTestId("job-result").first().click();
  await expect(page.getByTestId("image-source")).toContainText("Generated");
  await expect(page.getByTestId("image-dimensions")).toHaveText("64 × 80");

  // F007: a batch over chosen images, one of which fails.
  await page.getByRole("link", { name: "Batches" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Batches" })).toBeVisible();
  await page.getByTestId("batch-tool").selectOption("remove_bg");
  await page.getByLabel("linen-tote", { exact: true }).check();
  await page.getByLabel("desk-lamp", { exact: true }).check();
  await page.getByTestId("start-batch").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Remove background");
  await reloadUntil(page, page.getByTestId("count-pending"), "0");
  await expect(page.getByTestId("count-done")).toHaveText("1");
  await expect(page.getByTestId("count-failed")).toHaveText("1");
  await expect(page.getByTestId("batch-item").filter({ hasText: "desk-lamp" })).toContainText("No subject found");
  const zipHref = await page.getByTestId("download-zip").getAttribute("href");
  const zip = await runtime.fetch(zipHref, { role: "owner" });
  expect(zip.status).toBe(200);
  expect(zip.headers.get("content-type")).toBe("application/zip");
  const zipBytes = Buffer.from(await zip.arrayBuffer());
  expect(zipBytes.subarray(0, 2).toString()).toBe("PK");
  expect(zipBytes.toString("latin1")).toContain("linen-tote");

  // A whole folder, white background.
  await page.getByRole("link", { name: "Batches" }).click();
  await page.getByTestId("batch-tool").selectOption("white_bg");
  await page.getByTestId("batch-folder").selectOption({ label: "Spring catalog" });
  await page.getByTestId("start-batch").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("White background");
  await reloadUntil(page, page.getByTestId("count-done"), "1");
  await expect(page.getByTestId("batch-item")).toHaveCount(1);
  await page.getByRole("link", { name: "Batches" }).click();
  await expect(page.getByTestId("batch-row")).toHaveCount(2);

  // Deleting asks first and removes the file.
  await page.goto("/");
  await page.getByTestId("image-card").filter({ hasText: "desk-lamp" }).click();
  const lampId = imageId(page);
  await page.getByTestId("delete-image").click();
  await page.getByTestId("confirm-delete-image").click();
  await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
  await expect(page.getByTestId("image-card").filter({ hasText: "desk-lamp" })).toHaveCount(0);
  expect((await runtime.fetch(`/files/${lampId}`, { role: "owner" })).status).toBe(404);

  // Folder view, then the whole library as the public picture.
  await page.getByTestId("folder-link").filter({ hasText: "Spring catalog" }).click();
  await expect(page.getByTestId("image-card")).toHaveCount(1);
  await page.getByTestId("folder-link").filter({ hasText: "All images" }).click();
  await expect(page.getByTestId("image-card").first()).toBeVisible();
  await runtime.screenshot(page);
  await context.close();

  // A phone-sized smoke.
  const phone = await runtime.context("owner", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const small = await phone.newPage();
  await small.goto("/");
  await expect(small.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
  await expect(small.getByTestId("image-card").first()).toBeVisible();
  const overflow = await small.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await phone.close();
} finally {
  await runtime.close();
}
