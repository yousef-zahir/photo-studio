import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { FolderPlus, MoreHorizontal, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { z } from "zod";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { StudioShell } from "@/client/components/Studio";
import { Alert, AlertDescription, AlertTitle } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/client/components/ui/dropdown-menu";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { Spinner } from "@/client/components/ui/spinner";
import { errorMessage } from "@/client/lib/jobs";
import {
  createFolder,
  deleteFolder,
  getLibrary,
  renameFolder,
  uploadImage,
} from "@/serverFunctions/library";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];

export const Route = createFileRoute("/")({
  validateSearch: z.object({ folder: z.string().optional() }),
  loaderDeps: ({ search }) => ({ folder: search.folder }),
  loader: ({ deps }) => getLibrary({ data: { folderId: deps.folder } }),
  head: () => ({ meta: [{ title: "Library · Photo Studio" }] }),
  pendingComponent: () => (
    <StudioShell>
      <PageHeader title="Library" />
      <div className="flex justify-center py-16 text-muted-foreground">
        <Spinner />
      </div>
    </StudioShell>
  ),
  errorComponent: ({ error }) => (
    <StudioShell>
      <PageHeader title="Library" />
      <EmptyState kind="error" title="The library didn't load" description={errorMessage(error)} />
    </StudioShell>
  ),
  component: Library,
});

type FolderDialog = { mode: "create" } | { mode: "rename"; id: string; name: string };

function Library() {
  const { folders, images, folder } = Route.useLoaderData();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [folderDialog, setFolderDialog] = useState<FolderDialog | null>(null);
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);

  async function upload(files: File[]) {
    const failed: string[] = [];
    for (const [index, file] of files.entries()) {
      setProgress(`Uploading ${index + 1} of ${files.length}`);
      if (!ACCEPTED.includes(file.type)) {
        failed.push(`${file.name}: not a PNG, JPEG or WebP image`);
        continue;
      }
      const form = new FormData();
      form.set("file", file);
      if (folder) form.set("folderId", folder.id);
      try {
        await uploadImage({ data: form });
      } catch (cause) {
        failed.push(`${file.name}: ${errorMessage(cause)}`);
      }
    }
    setErrors(failed);
    setProgress(null);
    if (input.current) input.current.value = "";
    await router.invalidate();
  }

  return (
    <StudioShell>
      <PageHeader
        title="Library"
        description={folder ? folder.name : undefined}
        actions={
          <>
            <Button variant="outline" data-testid="new-folder" onClick={() => setFolderDialog({ mode: "create" })}>
              <FolderPlus data-icon="inline-start" />
              New folder
            </Button>
            <Button pending={progress !== null} onClick={() => input.current?.click()}>
              <Upload data-icon="inline-start" />
              {progress ?? "Upload"}
            </Button>
            <input
              ref={input}
              type="file"
              multiple
              accept={ACCEPTED.join(",")}
              className="sr-only"
              data-testid="upload-input"
              onChange={(event) => void upload([...(event.target.files ?? [])])}
            />
          </>
        }
      />

      <nav className="flex flex-wrap items-center gap-2" aria-label="Folders">
        <FolderLink active={!folder} name="All images" />
        {folders.map((f) => (
          <div key={f.id} className="flex items-center">
            <FolderLink active={folder?.id === f.id} name={f.name} id={f.id} />
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="ghost" size="icon-sm" aria-label={`Folder options for ${f.name}`} />}
              >
                <MoreHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onClick={() => setFolderDialog({ mode: "rename", id: f.id, name: f.name })}>
                  Rename
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => setDeleting(f)}>
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ))}
      </nav>

      {errors.length > 0 ? (
        <Alert variant="destructive">
          <AlertTitle>Some files weren't uploaded</AlertTitle>
          <AlertDescription>
            <ul>
              {errors.map((error) => (
                <li key={error} data-testid="upload-error">
                  {error}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {images.length === 0 ? (
        <div data-testid="library-empty">
          <EmptyState
            title={folder ? "This folder is empty" : "No images yet"}
            description={
              folder
                ? "Move images here from their page, or upload while this folder is open."
                : "Upload PNG, JPEG or WebP images and they will appear here."
            }
          />
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {images.map((image) => (
            <li key={image.id}>
              <Link
                to="/images/$imageId"
                params={{ imageId: image.id }}
                data-testid="image-card"
                className="block space-y-2 rounded-xl border border-border bg-card p-2 transition-colors hover:bg-muted"
              >
                <img
                  src={`/files/${image.id}`}
                  alt=""
                  loading="lazy"
                  className="aspect-square w-full rounded-lg bg-muted object-contain"
                />
                <div className="px-1 pb-1">
                  <p className="truncate text-sm font-medium">{image.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {image.width} × {image.height}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {folderDialog ? (
        <FolderNameDialog
          initial={folderDialog.mode === "rename" ? folderDialog.name : ""}
          title={folderDialog.mode === "rename" ? "Rename folder" : "New folder"}
          onClose={() => setFolderDialog(null)}
          onSave={async (name) => {
            if (folderDialog.mode === "rename") await renameFolder({ data: { id: folderDialog.id, name } });
            else await createFolder({ data: { name } });
            setFolderDialog(null);
            await router.invalidate();
          }}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={`Delete “${deleting.name}”?`}
          confirmLabel="Delete folder"
          destructive
          confirmTestId="confirm-delete-folder"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteFolder({ data: { id: deleting.id } });
            setDeleting(null);
            if (folder?.id === deleting.id) await router.navigate({ to: "/", search: {} });
            else await router.invalidate();
          }}
        >
          Its images stay in the library.
        </ConfirmDialog>
      ) : null}
    </StudioShell>
  );
}

function FolderLink({ active, name, id }: { active: boolean; name: string; id?: string }) {
  return (
    <Button
      variant={active ? "secondary" : "ghost"}
      size="sm"
      data-testid="folder-link"
      render={<Link to="/" search={id ? { folder: id } : {}} />}
    >
      {name}
    </Button>
  );
}

export function FolderNameDialog({
  title,
  initial,
  onSave,
  onClose,
}: {
  title: string;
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
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="folder-name">Name</Label>
            <Input
              id="folder-name"
              data-testid="folder-name"
              value={name}
              autoFocus
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
            />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button type="submit" pending={pending} data-testid="folder-save">
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
