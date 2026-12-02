import { createFileRoute, Link } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { StatusBadge } from "@/client/components/StatusBadge";
import { StudioShell, Thumb } from "@/client/components/Studio";
import { Button } from "@/client/components/ui/button";
import { Progress } from "@/client/components/ui/progress";
import { Spinner } from "@/client/components/ui/spinner";
import { BATCH_TOOL_LABEL, errorMessage, useRefreshWhile } from "@/client/lib/jobs";
import { getBatch } from "@/serverFunctions/edits";

export const Route = createFileRoute("/batches/$batchId")({
  loader: ({ params }) => getBatch({ data: { id: params.batchId } }),
  head: () => ({ meta: [{ title: "Batch · Photo Studio" }] }),
  pendingComponent: () => (
    <StudioShell>
      <div className="flex justify-center py-16 text-muted-foreground">
        <Spinner />
      </div>
    </StudioShell>
  ),
  errorComponent: ({ error }) => (
    <StudioShell>
      <EmptyState kind="error" title="This batch didn't load" description={errorMessage(error)} />
    </StudioShell>
  ),
  component: BatchPage,
});

function BatchPage() {
  const data = Route.useLoaderData();
  useRefreshWhile(!!data && data.pending > 0);
  if (!data) {
    return (
      <StudioShell>
        <div data-testid="not-found">
          <EmptyState kind="filtered" title="Batch not found" action={<Button render={<Link to="/batches" />}>See your batches</Button>} />
        </div>
      </StudioShell>
    );
  }
  const { batch, items, done, failed, pending } = data;
  const finished = pending === 0;

  return (
    <StudioShell>
      <PageHeader
        title={BATCH_TOOL_LABEL[batch.tool] ?? batch.tool}
        description={`${batch.total} ${batch.total === 1 ? "image" : "images"} · ${new Date(batch.createdAt).toLocaleString()}`}
        actions={
          finished && done > 0 ? (
            <Button data-testid="download-zip" render={<a href={`/downloads/batch/${batch.id}`} download />}>
              <Download data-icon="inline-start" />
              Download all
            </Button>
          ) : (
            <Button disabled>
              <Download data-icon="inline-start" />
              Download all
            </Button>
          )
        }
      />
      <div className="space-y-3">
        <dl className="grid grid-cols-3 gap-3">
          {(
            [
              ["Done", done, "count-done"],
              ["Failed", failed, "count-failed"],
              ["Pending", pending, "count-pending"],
            ] as const
          ).map(([label, value, testId]) => (
            <div key={label} className="rounded-xl border border-border bg-card px-4 py-3">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd data-testid={testId} className="text-2xl font-semibold tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <Progress value={items.length ? ((done + failed) / items.length) * 100 : 100} aria-label="Progress" />
      </div>
      {items.length === 0 ? (
        <EmptyState title="This batch has no images" />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {items.map((item) => (
            <li key={item.id} data-testid="batch-item" className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-sm font-medium">{item.sourceName ?? "Deleted image"}</p>
                {item.error ? <p className="text-sm text-destructive">{item.error}</p> : null}
              </div>
              {item.results.map((id) => (
                <Link key={id} to="/images/$imageId" params={{ imageId: id }} aria-label="Open result">
                  <Thumb id={id} alt="" className="size-10" />
                </Link>
              ))}
              <StatusBadge status={item.status} />
            </li>
          ))}
        </ul>
      )}
    </StudioShell>
  );
}
