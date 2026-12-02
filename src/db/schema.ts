import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Every row belongs to one member: `owner_id` is the Gateway's user id, and
// every query filters by it. Times are milliseconds since the epoch.

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const folders = sqliteTable(
  "folders",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    name: text("name").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("folders_owner").on(t.ownerId)],
);

export const images = sqliteTable(
  "images",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    folderId: text("folder_id"),
    /** The image this one was made from; null for uploads and generations. */
    parentId: text("parent_id"),
    /** The first image of its family: versions share it. */
    rootId: text("root_id").notNull(),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    bytes: integer("bytes").notNull(),
    /** upload, or the tool that made it. */
    source: text("source").notNull(),
    r2Key: text("r2_key").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    index("images_owner_created").on(t.ownerId, t.createdAt),
    index("images_root").on(t.ownerId, t.rootId),
  ],
);

export const batches = sqliteTable(
  "batches",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    tool: text("tool").notNull(),
    total: integer("total").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("batches_owner").on(t.ownerId, t.createdAt)],
);

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    orgId: text("org_id").notNull(),
    batchId: text("batch_id"),
    sourceImageId: text("source_image_id"),
    tool: text("tool").notNull(),
    /** JSON: the tool's options (colour, prompt, factor, ratio, ...). */
    params: text("params").notNull().default("{}"),
    status: text("status").notNull().default("queued"),
    error: text("error"),
    /** JSON array of the image ids the job made. */
    resultIds: text("result_ids").notNull().default("[]"),
    createdAt: integer("created_at").notNull(),
    finishedAt: integer("finished_at"),
  },
  (t) => [
    index("jobs_owner_created").on(t.ownerId, t.createdAt),
    index("jobs_source").on(t.sourceImageId),
    index("jobs_batch").on(t.batchId),
  ],
);
