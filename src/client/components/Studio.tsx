import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/client/components/AppShell";
import { StatusBadge } from "@/client/components/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/client/components/ui/alert";
import { describeJob, type JobStatus } from "@/client/lib/jobs";

const NAV_LINK =
  "text-sm text-muted-foreground transition-colors hover:text-foreground data-[status=active]:font-medium data-[status=active]:text-foreground";

/** The app's pages in the shell, with its three sections in the bar. */
export function StudioShell({ children }: { children: ReactNode }) {
  return (
    <AppShell
      nav={
        <nav className="flex items-center gap-3 sm:gap-4">
          <Link to="/" className={NAV_LINK} activeOptions={{ exact: true, includeSearch: false }}>
            Library
          </Link>
          <Link to="/generate" className={NAV_LINK}>
            Generate
          </Link>
          <Link to="/batches" className={NAV_LINK}>
            Batches
          </Link>
        </nav>
      }
    >
      {children}
    </AppShell>
  );
}

/** What a member sees where an AI tool would be when Replicate isn't set up. */
export function AiSetup() {
  return (
    <Alert data-testid="ai-setup">
      <AlertTitle>AI editing isn't set up</AlertTitle>
      <AlertDescription>
        A workspace admin can add a Replicate API token in the Gateway to turn it on.
      </AlertDescription>
    </Alert>
  );
}

export function Thumb({ id, alt, className = "size-14" }: { id: string; alt: string; className?: string }) {
  return (
    <img
      src={`/files/${id}`}
      alt={alt}
      loading="lazy"
      className={`${className} rounded-md border border-border bg-muted object-contain`}
    />
  );
}

export interface JobRow {
  id: string;
  tool: string;
  params: Record<string, string | number | Record<string, number>>;
  status: JobStatus;
  error: string | null;
  results: string[];
}

/** Jobs newest first: what each does, its status, its reason when failed, and its results. */
export function JobList({ jobs, testId = "job-row" }: { jobs: JobRow[]; testId?: string }) {
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card">
      {jobs.map((job) => (
        <li key={job.id} data-testid={testId} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="truncate text-sm">{describeJob(job.tool, job.params)}</p>
            {job.error ? (
              <p data-testid="job-error" className="text-sm text-destructive">
                {job.error}
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {job.results.map((id) => (
              <Link
                key={id}
                to="/images/$imageId"
                params={{ imageId: id }}
                data-testid="job-result"
                aria-label="Open result"
              >
                <Thumb id={id} alt="" className="size-10" />
              </Link>
            ))}
          </div>
          <StatusBadge status={job.status} />
        </li>
      ))}
    </ul>
  );
}
