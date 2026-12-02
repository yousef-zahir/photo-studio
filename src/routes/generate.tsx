import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { StatusBadge } from "@/client/components/StatusBadge";
import { AiSetup, StudioShell, Thumb } from "@/client/components/Studio";
import { Button } from "@/client/components/ui/button";
import { Label } from "@/client/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/client/components/ui/native-select";
import { Spinner } from "@/client/components/ui/spinner";
import { Textarea } from "@/client/components/ui/textarea";
import { errorMessage, useRefreshWhile } from "@/client/lib/jobs";
import { getGenerations, startGeneration } from "@/serverFunctions/edits";


const RATIOS = ["1:1", "4:5", "3:4", "9:16", "16:9"] as const;
type Ratio = (typeof RATIOS)[number];

export const Route = createFileRoute("/generate")({
  loader: () => getGenerations(),
  head: () => ({ meta: [{ title: "Generate · Photo Studio" }] }),
  pendingComponent: () => (
    <StudioShell>
      <PageHeader title="Generate" />
      <div className="flex justify-center py-16 text-muted-foreground">
        <Spinner />
      </div>
    </StudioShell>
  ),
  errorComponent: ({ error }) => (
    <StudioShell>
      <PageHeader title="Generate" />
      <EmptyState kind="error" title="Generation history didn't load" description={errorMessage(error)} />
    </StudioShell>
  ),
  component: Generate,
});

function Generate() {
  const { history, aiReady } = Route.useLoaderData();
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [ratio, setRatio] = useState<Ratio>("1:1");
  const [count, setCount] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  useRefreshWhile(history.some((j) => j.status === "queued" || j.status === "running"));

  return (
    <StudioShell>
      <PageHeader title="Generate" />
      {aiReady ? (
        <form
          className="space-y-4 rounded-xl border border-border bg-card p-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!prompt.trim()) return setError("Write a prompt first.");
            setError(null);
            setPending(true);
            try {
              await startGeneration({ data: { prompt: prompt.trim(), ratio, count } });
              await router.invalidate();
            } catch (cause) {
              setError(errorMessage(cause));
            } finally {
              setPending(false);
            }
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="prompt">Prompt</Label>
            <Textarea
              id="prompt"
              data-testid="prompt"
              rows={3}
              maxLength={500}
              placeholder="A glass perfume bottle on wet black stone, studio lighting"
              value={prompt}
              aria-invalid={error ? true : undefined}
              onChange={(event) => setPrompt(event.target.value)}
            />
            {error ? (
              <p data-testid="prompt-error" role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <Label className="flex flex-col items-start gap-2">
              Aspect ratio
              <NativeSelect data-testid="aspect-ratio" value={ratio} onChange={(e) => setRatio(e.target.value as Ratio)}>
                {RATIOS.map((r) => (
                  <NativeSelectOption key={r} value={r}>
                    {r}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Label>
            <Label className="flex flex-col items-start gap-2">
              Images
              <NativeSelect data-testid="count" value={String(count)} onChange={(e) => setCount(Number(e.target.value))}>
                {[1, 2, 3, 4].map((n) => (
                  <NativeSelectOption key={n} value={String(n)}>
                    {n}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Label>
            <Button type="submit" data-testid="generate" pending={pending}>
              Generate
            </Button>
          </div>
        </form>
      ) : (
        <AiSetup />
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">History</h2>
        {history.length === 0 ? (
          <div data-testid="history-empty">
            <EmptyState title="No prompts yet" description="Each prompt you run will be listed here with its images." />
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {history.map((job) => {
              const params = job.params as { prompt: string; ratio: Ratio; count: number };
              return (
                <li key={job.id} data-testid="history-row" className="space-y-3 px-4 py-3">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm">{params.prompt}</p>
                      <p className="text-xs text-muted-foreground">
                        {params.ratio} · {params.count} {params.count === 1 ? "image" : "images"} ·{" "}
                        {new Date(job.createdAt).toLocaleString()}
                      </p>
                      {job.error ? <p className="text-sm text-destructive">{job.error}</p> : null}
                    </div>
                    <StatusBadge status={job.status} />
                    <Button
                      variant="ghost"
                      size="sm"
                      data-testid="reuse-prompt"
                      onClick={() => {
                        setPrompt(params.prompt);
                        setRatio(params.ratio);
                        setCount(params.count);
                      }}
                    >
                      <RotateCcw data-icon="inline-start" />
                      Reuse
                    </Button>
                  </div>
                  {job.results.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {job.results.map((id) => (
                        <Link key={id} to="/images/$imageId" params={{ imageId: id }} data-testid="job-result" aria-label="Open result">
                          <Thumb id={id} alt="" className="size-20" />
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </StudioShell>
  );
}
