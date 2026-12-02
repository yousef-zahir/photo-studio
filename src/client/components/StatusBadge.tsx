import { Badge } from "@/client/components/ui/badge";
import { STATUS_LABEL, type JobStatus } from "@/client/lib/jobs";

const VARIANT = {
  queued: "outline",
  running: "secondary",
  succeeded: "success",
  failed: "destructive",
} as const;

export function StatusBadge({ status }: { status: JobStatus }) {
  return (
    <Badge variant={VARIANT[status]} data-testid="job-status">
      {STATUS_LABEL[status]}
    </Badge>
  );
}
