// Images, their bytes and folders survive a restart.
import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { file, productPhoto } from "./lib.mjs";

const runtime = await startRuntime();
try {
  let context = await runtime.context("owner");
  let page = await context.newPage();
  await page.goto("/");
  await page.getByTestId("new-folder").click();
  await page.getByTestId("folder-name").fill("Autumn range");
  await page.getByTestId("folder-save").click();
  await expect(page.getByTestId("folder-link").filter({ hasText: "Autumn range" })).toBeVisible();
  await page.getByTestId("upload-input").setInputFiles([file("wool-scarf.png", productPhoto(140, 100, [150, 40, 50]))]);
  await page.getByTestId("image-card").first().click();
  const id = new URL(page.url()).pathname.split("/").pop();
  await page.getByTestId("move-folder").selectOption({ label: "Autumn range" });
  await expect(page.getByTestId("image-folder")).toHaveText("Autumn range");
  const before = Buffer.from(await (await runtime.fetch(`/files/${id}`, { role: "owner" })).arrayBuffer());
  await context.close();

  await runtime.restart();

  const after = await runtime.fetch(`/files/${id}`, { role: "owner" });
  expect(after.status).toBe(200);
  expect(Buffer.from(await after.arrayBuffer()).equals(before)).toBe(true);
  context = await runtime.context("owner");
  page = await context.newPage();
  await page.goto("/");
  await page.getByTestId("folder-link").filter({ hasText: "Autumn range" }).click();
  await expect(page.getByTestId("image-card")).toHaveCount(1);
  await expect(page.getByTestId("image-card")).toContainText("wool-scarf");
  await page.getByTestId("image-card").first().click();
  await expect(page.getByTestId("image-dimensions")).toHaveText("140 × 100");
  await context.close();
} finally {
  await runtime.close();
}
