import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Download, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { ImageTools } from "@/client/components/ImageTools";
import { PageHeader } from "@/client/components/PageHeader";
import { JobList, StudioShell } from "@/client/components/Studio";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/client/components/ui/native-select";
import { Spinner } from "@/client/components/ui/spinner";
import { TOOL_LABEL, errorMessage, formatBytes, useRefreshWhile } from "@/client/lib/jobs";
import { deleteImage, getImage, moveImage, renameImage } from "@/serverFunctions/library";

export const Route = createFileRoute("/images/$imageId")({
  loader: ({ params }) => getImage({ data: { id: params.imageId } }),
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.image.name ?? "Image"} · Photo Studio` }],
  }),
  pendingComponent: () => (
    <StudioShell>
      <div className="flex justify-center py-16 text-muted-foreground">
        <Spinner />
      </div>
    </StudioShell>
  ),
  errorComponent: ({ error }) => (
    <StudioShell>
      <EmptyState kind="error" title="This image didn't load" description={errorMessage(error)} />
    </StudioShell>
  ),
  component: ImagePage,
});

function ImagePage() {
  const data = Route.useLoaderData();
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pending, setPending] = useState(false);
  useRefreshWhile(!!data?.jobs.some((j) => j.status === "queued" || j.status === "running"));

  if (!data) {
    return (
      <StudioShell>
        <div data-testid="not-found">
          <EmptyState
            kind="filtered"
            title="Image not found"
            description="It may have been deleted."
            action={<Button render={<Link to="/" />}>Back to the library</Button>}
          />
        </div>
      </StudioShell>
    );
  }
  const { image, folder, parent, versions, folders, backgrounds, jobs, aiReady } = data;

  return (
    <StudioShell>
      <PageHeader
        title={image.name}
        description={
          <dl className="flex flex-wrap gap-x-5 gap-y-1">
            <div className="flex gap-1">
              <dt className="sr-only">Size</dt>
              <dd data-testid="image-dimensions" className="tabular-nums">
                {image.width} × {image.height}
              </dd>
              <dd>· {formatBytes(image.bytes)}</dd>
            </div>
            <div className="flex gap-1">
              <dt className="sr-only">Source</dt>
              <dd data-testid="image-source">{TOOL_LABEL[image.source] ?? image.source}</dd>
              {parent ? (
                <dd>
                  from{" "}
                  <Link
                    to="/images/$imageId"
                    params={{ imageId: parent.id }}
                    data-testid="image-parent"
                    className="text-foreground underline underline-offset-2"
                  >
                    {parent.name}
                  </Link>
                </dd>
              ) : null}
            </div>
            <div className="flex gap-1">
              <dt>Folder:</dt>
              <dd data-testid="image-folder">{folder?.name ?? "None"}</dd>
            </div>
          </dl>
        }
        actions={
          <>
            <Button variant="outline" data-testid="rename-image" onClick={() => setRenaming(true)}>
              <Pencil data-icon="inline-start" />
              Rename
            </Button>
            <Button
              variant="outline"
              data-testid="download-image"
              render={<a href={`/files/${image.id}?download=1`} download />}
            >
              <Download data-icon="inline-start" />
              Download
            </Button>
            <Button variant="outline" data-testid="delete-image" onClick={() => setDeleting(true)}>
              <Trash2 data-icon="inline-start" />
              Delete
            </Button>
          </>
        }
      />

      <div className="space-y-3">
        <img
          src={`/files/${image.id}`}
          alt={image.name}
          className="mx-auto max-h-[60vh] max-w-full rounded-xl border border-border bg-muted object-contain"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Label className="flex items-center gap-2 font-normal">
            Move to
            <NativeSelect
              data-testid="move-folder"
              value={image.folderId ?? ""}
              onChange={async (event) => {
                await moveImage({ data: { id: image.id, folderId: event.target.value || null } });
                await router.invalidate();
              }}
            >
              <NativeSelectOption value="">No folder</NativeSelectOption>
              {folders.map((f) => (
                <NativeSelectOption key={f.id} value={f.id}>
                  {f.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Label>
        </div>
      </div>

      {versions.length > 1 ? (
        <section className="space-y-3">
          <h2 className="text-sm font-medium">Versions</h2>
          <ul className="flex gap-2 overflow-x-auto pb-1">
            {versions.map((v) => (
              <li key={v.id} className="shrink-0">
                <Link
                  to="/images/$imageId"
                  params={{ imageId: v.id }}
                  data-testid="version-link"
                  title={v.name}
                  aria-current={v.id === image.id ? "page" : undefined}
                  className="block rounded-lg border-2 border-transparent aria-[current=page]:border-primary"
                >
                  <img src={`/files/${v.id}`} alt={v.name} loading="lazy" className="size-16 rounded-md bg-muted object-contain" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Edit</h2>
        <ImageTools image={image} aiReady={aiReady} backgrounds={backgrounds} />
      </section>

      {jobs.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-sm font-medium">Edits of this image</h2>
          <JobList jobs={jobs} />
        </section>
      ) : null}

      {renaming ? (
        <RenameDialog
          initial={image.name}
          onClose={() => setRenaming(false)}
          onSave={async (name) => {
            await renameImage({ data: { id: image.id, name } });
            setRenaming(false);
            await router.invalidate();
          }}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={`Delete “${image.name}”?`}
          confirmLabel="Delete image"
          destructive
          pending={pending}
          confirmTestId="confirm-delete-image"
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            setPending(true);
            await deleteImage({ data: { id: image.id } });
            await router.navigate({ to: "/", search: {} });
          }}
        >
          Versions made from it stay in the library.
        </ConfirmDialog>
      ) : null}
    </StudioShell>
  );
}

function RenameDialog({
  initial,
  onSave,
  onClose,
}: {
  initial: string;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent>
        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!name.trim()) return setError("Give it a name");
            setPending(true);
            try {
              await onSave(name.trim());
            } catch (cause) {
              setError(errorMessage(cause));
              setPending(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Rename image</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="image-name">Name</Label>
            <Input
              id="image-name"
              data-testid="image-name"
              value={name}
              autoFocus
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
            />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button type="submit" pending={pending} data-testid="image-name-save">
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
