import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { AiSetup, StudioShell } from "@/client/components/Studio";
import { Button } from "@/client/components/ui/button";
import { Label } from "@/client/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/client/components/ui/native-select";
import { Spinner } from "@/client/components/ui/spinner";
import { BATCH_TOOL_LABEL, errorMessage } from "@/client/lib/jobs";
import { getBatches, startBatch } from "@/serverFunctions/edits";

type Tool = "remove_bg" | "white_bg" | "upscale";

export const Route = createFileRoute("/batches/")({
  loader: () => getBatches(),
  head: () => ({ meta: [{ title: "Batches · Photo Studio" }] }),
  pendingComponent: () => (
    <StudioShell>
      <PageHeader title="Batches" />
      <div className="flex justify-center py-16 text-muted-foreground">
        <Spinner />
      </div>
    </StudioShell>
  ),
  errorComponent: ({ error }) => (
    <StudioShell>
      <PageHeader title="Batches" />
      <EmptyState kind="error" title="Batches didn't load" description={errorMessage(error)} />
    </StudioShell>
  ),
  component: Batches,
});

function Batches() {
  const { batches, images, folders, aiReady } = Route.useLoaderData();
  const router = useRouter();
  const [tool, setTool] = useState<Tool>("remove_bg");
  const [folderId, setFolderId] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <StudioShell>
      <PageHeader title="Batches" />
      {!aiReady ? (
        <AiSetup />
      ) : images.length === 0 ? (
        <EmptyState title="No images to edit" description="Upload images to the library, then pick them here." />
      ) : (
        <form
          className="space-y-4 rounded-xl border border-border bg-card p-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!folderId && picked.length === 0) return setError("Pick images or a folder.");
            setError(null);
            setPending(true);
            try {
              const batch = await startBatch({
                data: folderId ? { tool, folderId } : { tool, imageIds: picked },
              });
              await router.navigate({ to: "/batches/$batchId", params: { batchId: batch.id } });
            } catch (cause) {
              setError(errorMessage(cause));
              setPending(false);
            }
          }}
        >
          <div className="flex flex-wrap items-end gap-4">
            <Label className="flex flex-col items-start gap-2">
              Edit
              <NativeSelect data-testid="batch-tool" value={tool} onChange={(e) => setTool(e.target.value as Tool)}>
                {Object.entries(BATCH_TOOL_LABEL).map(([value, label]) => (
                  <NativeSelectOption key={value} value={value}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Label>
            <Label className="flex flex-col items-start gap-2">
              Images
              <NativeSelect data-testid="batch-folder" value={folderId} onChange={(e) => setFolderId(e.target.value)}>
                <NativeSelectOption value="">Picked below</NativeSelectOption>
                {folders.map((f) => (
                  <NativeSelectOption key={f.id} value={f.id}>
                    {f.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Label>
            <Button type="submit" data-testid="start-batch" pending={pending}>
              Start batch
            </Button>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          {folderId ? null : (
            <ul className="grid max-h-96 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
              {images.map((image) => (
                <li key={image.id}>
                  <Label className="flex items-center gap-2 rounded-lg border border-border p-2 font-normal has-checked:border-primary">
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={picked.includes(image.id)}
                      onChange={(e) =>
                        setPicked(e.target.checked ? [...picked, image.id] : picked.filter((id) => id !== image.id))
                      }
                    />
                    <img src={`/files/${image.id}`} alt="" loading="lazy" className="size-10 rounded bg-muted object-contain" />
                    <span className="min-w-0 truncate">{image.name}</span>
                  </Label>
                </li>
              ))}
            </ul>
          )}
        </form>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Past batches</h2>
        {batches.length === 0 ? (
          <EmptyState title="No batches yet" description="Batches you start will be listed here." />
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {batches.map((batch) => (
              <li key={batch.id} data-testid="batch-row">
                <Link
                  to="/batches/$batchId"
                  params={{ batchId: batch.id }}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-muted"
                >
                  <span className="flex-1 text-sm font-medium">{BATCH_TOOL_LABEL[batch.tool] ?? batch.tool}</span>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {batch.done} done · {batch.failed} failed · {batch.pending} pending
                  </span>
                  <span className="text-xs text-muted-foreground">{new Date(batch.createdAt).toLocaleString()}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </StudioShell>
  );
}
