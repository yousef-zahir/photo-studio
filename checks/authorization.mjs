// Who may reach what: no sign-in of the app's own, private paths, per-owner
// objects, the admin-only usage counts, and AI tools refused without setup.
import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { file, productPhoto } from "./lib.mjs";

const runtime = await startRuntime();
try {
  await runtime.assertPrivateAccess(["/", "/generate", "/batches"]);

  // The owner uploads an image and makes a folder.
  const ownerContext = await runtime.context("owner");
  const owner = await ownerContext.newPage();
  await owner.goto("/");
  await owner.getByTestId("new-folder").click();
  await owner.getByTestId("folder-name").fill("Owner only");
  await owner.getByTestId("folder-save").click();
  await expect(owner.getByTestId("folder-link").filter({ hasText: "Owner only" })).toBeVisible();
  await owner.getByTestId("upload-input").setInputFiles([file("walnut-bowl.png", productPhoto(120, 90, [120, 80, 50]))]);
  await owner.getByTestId("image-card").first().click();
  const id = new URL(owner.url()).pathname.split("/").pop();

  // Without the Replicate capability the AI tools show setup and make no job.
  await owner.getByRole("tab", { name: "Background" }).click();
  await expect(owner.getByTestId("ai-setup")).toBeVisible();
  await expect(owner.getByTestId("remove-background")).toHaveCount(0);
  await owner.goto("/generate");
  await expect(owner.getByTestId("ai-setup")).toBeVisible();
  const db = await runtime.database();
  expect((await db.prepare("SELECT count(*) AS n FROM jobs").first()).n).toBe(0);

  // The file route: the owner only.
  expect((await runtime.fetch(`/files/${id}`, { role: "owner" })).status).toBe(200);
  for (const role of ["member"]) {
    const response = await runtime.fetch(`/files/${id}`, { role });
    expect(response.status).toBe(404);
  }
  for (const role of [undefined, "outsider"]) {
    const response = await runtime.fetch(`/files/${id}`, role ? { role } : {});
    expect([401, 403, 302]).toContain(response.status);
    expect(response.headers.get("content-type") ?? "").not.toContain("image/");
  }

  // Another member sees none of it and can change none of it.
  const memberContext = await runtime.context("member");
  const member = await memberContext.newPage();
  await member.goto("/");
  await expect(member.getByTestId("library-empty")).toBeVisible();
  await expect(member.getByTestId("folder-link").filter({ hasText: "Owner only" })).toHaveCount(0);
  await member.goto(`/images/${id}`);
  await expect(member.getByTestId("not-found")).toBeVisible();
  await expect(member.getByTestId("delete-image")).toHaveCount(0);
  await expect(member.getByTestId("rename-image")).toHaveCount(0);
  await expect(member.locator("body")).not.toContainText("walnut-bowl");

  // A batch of the owner's: neither its page nor its zip opens for the member.
  await db.prepare("INSERT INTO batches (id, owner_id, tool, total, created_at) VALUES ('b-owner', 'owner', 'remove_bg', 0, ?)").bind(Date.now()).run();
  await member.goto("/batches/b-owner");
  await expect(member.getByTestId("not-found")).toBeVisible();
  expect((await runtime.fetch("/downloads/batch/b-owner", { role: "member" })).status).toBe(404);
  expect((await runtime.fetch("/downloads/batch/b-owner", { role: "owner" })).status).toBe(200);
  await member.goto("/batches");
  await expect(member.getByTestId("batch-row")).toHaveCount(0);

  // The member's own upload stays theirs.
  await member.goto("/");
  await member.getByTestId("upload-input").setInputFiles([file("brass-key.png", productPhoto(80, 80, [190, 160, 60]))]);
  await expect(member.getByTestId("image-card")).toHaveCount(1);
  await owner.goto("/");
  await expect(owner.getByTestId("image-card")).toHaveCount(1);
  await expect(owner.getByTestId("image-card")).toContainText("walnut-bowl");

  // Workspace usage counts are for admins only.
  const usage = await runtime.fetch("/admin/usage", { role: "owner" });
  expect(usage.status).toBe(200);
  expect(await usage.json()).toMatchObject({ images: 2 });
  expect((await runtime.fetch("/admin/usage", { role: "member" })).status).toBe(403);

  // No sign-in of its own.
  for (const path of ["/login", "/signin", "/sign-in", "/signup", "/logout", "/auth/login"]) {
    const response = await runtime.fetch(path, { role: "member" });
    expect(response.status).toBe(404);
  }
  const home = await runtime.fetch("/", { role: "member" });
  expect(home.headers.get("set-cookie")).toBeNull();
  expect(await home.text()).not.toMatch(/type="password"/);
  await ownerContext.close();
  await memberContext.close();
} finally {
  await runtime.close();
}
