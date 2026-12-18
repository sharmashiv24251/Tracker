"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { FunctionReturnType } from "convex/server";
import {
  CheckSquare,
  ImagePlus,
  Loader2,
  Plus,
  Square,
  Trash2,
  UploadCloud,
  X,
  ZoomIn,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Status, TaskSpace } from "@/lib/status";
import { useIdentity } from "@/lib/identity";
import { useUploadImage } from "@/lib/useUploadImage";
import type { FileRef } from "@/lib/upload";
import { Modal } from "./ui/Modal";
import { Button } from "./ui/Button";
import { HoldButton } from "./ui/HoldButton";
import { AssigneePicker, ProjectPicker, StatusPicker } from "./pickers";
import { ImageLightbox, LightboxImage } from "./ImageLightbox";
import { CampaignPicker } from "./content/campaigns/CampaignPicker";
import { CommentThread } from "./comments/CommentThread";

type TaskDetail = NonNullable<FunctionReturnType<typeof api.tasks.get>>;
type SubtaskDetail = TaskDetail["subtasks"][number];
type Person = FunctionReturnType<typeof api.people.list>[number];

/** Campaign placement for a new content task (usually the active filter). */
export type CampaignPlacement = {
  campaignId: Id<"campaigns"> | null;
  projectId: Id<"campaignProjects"> | null;
};

const UNSORTED: CampaignPlacement = { campaignId: null, projectId: null };

/** Paste / drop inside a comment composer belongs to the comment, not to the task. */
function isInCommentComposer(target: EventTarget | null): boolean {
  return Boolean((target as Element | null)?.closest?.("[data-comment-composer]"));
}

function imageFilesOf(list: FileList | File[] | null | undefined): File[] {
  return Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
}

/** A photo picked in the create form: kept local until the task is created. */
type PendingPhoto = { key: string; file: File; url: string };

export function TaskModal({
  open,
  onClose,
  taskId,
  defaultStatus = "todo",
  space = "coding",
  defaultCampaign,
}: {
  open: boolean;
  onClose: () => void;
  taskId: Id<"tasks"> | null;
  defaultStatus?: Status;
  /** The board a new task is created on. Existing tasks use their own space. */
  space?: TaskSpace;
  /** Content only: where a new task is filed. Defaults to Unsorted. */
  defaultCampaign?: CampaignPlacement;
}) {
  const [activeId, setActiveId] = useState<Id<"tasks"> | null>(taskId);
  // Re-sync with the requested task whenever the modal opens or the request changes
  // (adjusting state during render instead of in an effect).
  const [synced, setSynced] = useState({ open, taskId });
  if (synced.open !== open || synced.taskId !== taskId) {
    setSynced({ open, taskId });
    if (open) setActiveId(taskId);
  }

  return (
    <Modal open={open} onClose={onClose} maxWidthClassName="max-w-xl">
      {activeId ? (
        <TaskEditor taskId={activeId} onClose={onClose} />
      ) : (
        <TaskCreateForm
          space={space}
          defaultStatus={defaultStatus}
          defaultCampaign={defaultCampaign ?? UNSORTED}
          onCreated={(id) => setActiveId(id)}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

function TaskCreateForm({
  space,
  defaultStatus,
  defaultCampaign,
  onCreated,
  onClose,
}: {
  space: TaskSpace;
  defaultStatus: Status;
  defaultCampaign: CampaignPlacement;
  onCreated: (id: Id<"tasks">) => void;
  onClose: () => void;
}) {
  const { me } = useIdentity();
  const projects = useQuery(api.projects.list) ?? [];
  const people = useQuery(api.people.list) ?? [];
  const createTask = useMutation(api.tasks.create);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<Status>(defaultStatus);
  const [projectId, setProjectId] = useState<Id<"projects"> | null>(null);
  const [placement, setPlacement] = useState<CampaignPlacement>(defaultCampaign);
  const [assigneeId, setAssigneeId] = useState<Id<"people"> | null | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uploadImage = useUploadImage({ area: "tasks" });

  // Photos stay local (object URLs) until submit, so cancelling never leaves orphaned files.
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const objectUrls = useRef<Set<string>>(new Set());

  const addPhotos = useCallback((files: File[]) => {
    if (files.length === 0) return;
    const added = files.map((file) => {
      const url = URL.createObjectURL(file);
      objectUrls.current.add(url);
      return { key: `${url}`, file, url };
    });
    setPhotos((prev) => [...prev, ...added]);
  }, []);

  const removePhoto = (photo: PendingPhoto) => {
    URL.revokeObjectURL(photo.url);
    objectUrls.current.delete(photo.url);
    setPhotos((prev) => prev.filter((p) => p.key !== photo.key));
  };

  useEffect(() => {
    const urls = objectUrls.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  // Paste an image anywhere while the form is open.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isInCommentComposer(e.target)) return;
      const files = imageFilesOf(e.clipboardData?.files);
      if (files.length === 0) return;
      e.preventDefault();
      addPhotos(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addPhotos]);

  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes("Files") || isInCommentComposer(e.target)) return;
    e.preventDefault();
    setIsDragOver(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragOver(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    setIsDragOver(false);
    if (isInCommentComposer(e.target)) return;
    const files = imageFilesOf(e.dataTransfer.files);
    if (files.length === 0) return;
    e.preventDefault();
    addPhotos(files);
  };

  const isContent = space === "content";
  // New tasks are assigned to whoever is using the app, unless changed.
  const effectiveAssigneeId = assigneeId !== undefined ? assigneeId : (me?._id ?? null);
  const effectiveProjectId = projectId ?? projects[0]?._id ?? null;
  const needsProject = !isContent && !effectiveProjectId;
  // A photo on its own is enough; the title is optional then.
  const canSubmit = (title.trim() !== "" || photos.length > 0) && !needsProject && !submitting;

  const submit = async () => {
    const trimmed = title.trim();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const attachmentIds =
        photos.length > 0 ? await Promise.all(photos.map((p) => uploadImage(p.file))) : undefined;
      const common = {
        title: trimmed,
        attachmentIds,
        description: description.trim() || undefined,
        status,
        assigneeId: effectiveAssigneeId ?? undefined,
        createdById: me?._id,
      };
      const id = isContent
        ? await createTask({
            ...common,
            space: "content",
            campaignId: placement.campaignId ?? undefined,
            campaignProjectId: placement.projectId ?? undefined,
          })
        : await createTask({
            ...common,
            space: "coding",
            projectId: effectiveProjectId ?? undefined,
          });
      onCreated(id);
    } catch (err) {
      console.error("Failed to create task:", err);
      setError("Couldn't create the task. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`relative p-5 transition-shadow ${isDragOver ? "ring-2 ring-inset ring-accent/40" : ""}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDragOver && (
        <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-xl border border-dashed border-accent bg-accent-soft/70 text-[13px] font-medium text-accent">
          <ImagePlus size={16} className="mr-1.5" /> Drop images to attach
        </div>
      )}
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-[17px] font-bold tracking-tight text-foreground [font-stretch:110%]">
          New task
        </h2>
        <button
          onClick={onClose}
          className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          aria-label="Close"
        >
          <X size={16} />
        </button>
      </div>

      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void submit();
          }
        }}
        placeholder="What needs doing? (a photo also works)"
        className="mt-4 w-full bg-transparent text-[16px] font-medium text-foreground outline-none placeholder:text-muted"
      />
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Add a description…"
        rows={3}
        className="mt-2 w-full resize-none bg-transparent text-[13px] leading-relaxed text-muted-strong outline-none placeholder:text-muted"
      />

      {photos.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {photos.map((photo) => (
            <div
              key={photo.key}
              className="group relative size-16 overflow-hidden rounded-lg border border-border bg-surface-hover"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt="" className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => removePhoto(photo)}
                disabled={submitting}
                className="absolute right-0.5 top-0.5 rounded-md bg-black/60 p-0.5 text-white opacity-0 transition-opacity hover:bg-black/80 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                aria-label="Remove photo"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {!isContent && projects.length === 0 ? (
        <p className="mt-3 text-[12px] text-muted">
          Create a project first from the Projects menu.
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <StatusPicker space={space} value={status} onChange={setStatus} />
          {isContent ? (
            <CampaignPicker
              campaignId={placement.campaignId}
              projectId={placement.projectId}
              onChange={setPlacement}
            />
          ) : (
            effectiveProjectId && (
              <ProjectPicker
                projects={projects}
                value={effectiveProjectId}
                onChange={setProjectId}
              />
            )
          )}
          <AssigneePicker
            people={people as Person[]}
            value={effectiveAssigneeId}
            onChange={setAssigneeId}
          />
          <label
            title="Attach photos (or paste / drop them)"
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-[12px] font-medium text-foreground transition-colors hover:bg-surface-hover ${submitting ? "pointer-events-none opacity-60" : ""}`}
          >
            <ImagePlus size={12} className="text-muted" />
            {photos.length > 0 ? `${photos.length} photo${photos.length === 1 ? "" : "s"}` : "Add photo"}
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              disabled={submitting}
              onChange={(e) => {
                addPhotos(imageFilesOf(e.target.files));
                e.target.value = "";
              }}
            />
          </label>
        </div>
      )}

      {error && <p className="mt-3 text-[12px] text-danger">{error}</p>}

      <div className="mt-5 flex justify-end gap-2 border-t border-border pt-4">
        <Button variant="secondary" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={() => void submit()}
          disabled={!canSubmit}
        >
          {submitting ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 size={13} className="animate-spin" />
              {photos.length > 0 ? "Uploading…" : "Creating…"}
            </span>
          ) : (
            "Create task"
          )}
        </Button>
      </div>
    </div>
  );
}

function TaskEditor({ taskId, onClose }: { taskId: Id<"tasks">; onClose: () => void }) {
  const data = useQuery(api.tasks.get, { id: taskId });

  if (data === undefined) {
    return <div className="p-10 text-center text-[13px] text-muted">Loading…</div>;
  }
  if (data === null) {
    return (
      <div className="p-10 text-center text-[13px] text-muted">
        This task was deleted.
        <div className="mt-4">
          <Button size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    );
  }
  // Keyed so the local title / description drafts start fresh for every task.
  return <TaskEditorBody key={data._id} data={data} onClose={onClose} />;
}

function TaskEditorBody({ data, onClose }: { data: TaskDetail; onClose: () => void }) {
  const taskId = data._id;
  const space: TaskSpace = data.space ?? "coding";
  const projects = useQuery(api.projects.list) ?? [];
  const people = (useQuery(api.people.list) ?? []) as Person[];
  const updateTask = useMutation(api.tasks.update);
  const removeTask = useMutation(api.tasks.remove);
  const createSubtask = useMutation(api.subtasks.create);
  const updateSubtask = useMutation(api.subtasks.update);
  const removeSubtask = useMutation(api.subtasks.remove);
  const uploadImage = useUploadImage({ area: "tasks" });

  const [title, setTitle] = useState(data.title);
  const [description, setDescription] = useState(data.description ?? "");
  const [newSubtask, setNewSubtask] = useState("");
  const [uploading, setUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  // Track the viewed attachment by id so the viewer closes itself if that
  // attachment is removed, and stays on the right image if the list changes.
  const [viewerId, setViewerId] = useState<string | null>(null);

  const uploadFiles = useCallback(
    async (files: File[] | FileList) => {
      const fileArray = Array.from(files).filter((f) => f.type.startsWith("image/"));
      if (fileArray.length === 0 || uploading) return;
      setUploading(true);
      try {
        const uploaded = await Promise.all(fileArray.map((f) => uploadImage(f)));
        await updateTask({
          id: taskId,
          attachmentIds: [...(data.attachmentIds ?? []), ...uploaded],
        });
      } catch (err) {
        console.error("Failed to upload image:", err);
      } finally {
        setUploading(false);
      }
    },
    [data, taskId, updateTask, uploadImage, uploading],
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      if (isInCommentComposer(e.target)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        void uploadFiles(imageFiles);
      }
    },
    [uploadFiles],
  );

  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      e.stopPropagation();
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void uploadFiles(e.dataTransfer.files);
    }
  };

  const saveTitle = () => {
    const trimmed = title.trim();
    // Untitled is fine while the task has a photo; otherwise keep the previous title.
    const allowEmpty = data.attachmentIds !== undefined && data.attachmentIds.length > 0;
    if (trimmed === data.title.trim()) setTitle(data.title);
    else if (trimmed || allowEmpty) void updateTask({ id: taskId, title: trimmed });
    else setTitle(data.title);
  };

  const saveDescription = () => {
    if (description !== (data.description ?? "")) {
      void updateTask({ id: taskId, description: description.trim() ? description : null });
    }
  };

  // An untitled task is its photo: the last one can't go until the task has a title.
  const lastPhotoLocked =
    (data.attachmentIds?.length ?? 0) <= 1 && !data.title.trim() && !title.trim();

  const removeAttachment = (id: FileRef) => {
    if (lastPhotoLocked) return;
    void updateTask({
      id: taskId,
      attachmentIds: (data.attachmentIds ?? []).filter((a) => a !== id),
    });
  };

  const viewerImages: LightboxImage[] = data.attachments.flatMap((a) =>
    a.url ? [{ id: a.id, url: a.url, fileId: a.id }] : [],
  );
  const viewerIndex = viewerId ? viewerImages.findIndex((img) => img.id === viewerId) : -1;

  const addSubtask = async () => {
    const text = newSubtask.trim();
    if (!text) return;
    setNewSubtask("");
    await createSubtask({ taskId, text });
  };

  return (
    <div className="flex flex-col" onPaste={handlePaste}>
      <div className="space-y-5 p-5">
        <div className="flex items-start justify-between gap-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={saveTitle}
            className="w-full bg-transparent font-heading text-[19px] font-bold tracking-tight text-foreground outline-none [font-stretch:105%] placeholder:text-muted"
            placeholder="Untitled"
          />
          <button
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={saveDescription}
          placeholder="Add a description…"
          rows={3}
          className="-mx-3 w-[calc(100%+1.5rem)] resize-none rounded-lg border border-transparent px-3 py-2 text-[13px] leading-relaxed text-muted-strong outline-none transition-colors placeholder:text-muted hover:bg-surface-hover focus:border-border focus:bg-surface-hover"
        />

        <div className="flex flex-wrap gap-2">
          <StatusPicker
            space={space}
            value={data.status}
            onChange={(status) => void updateTask({ id: taskId, status })}
          />
          {space === "content" ? (
            <CampaignPicker
              campaignId={data.campaignId ?? null}
              projectId={data.campaignProjectId ?? null}
              onChange={(v) =>
                void updateTask({
                  id: taskId,
                  campaignId: v.campaignId,
                  campaignProjectId: v.projectId,
                })
              }
            />
          ) : (
            <ProjectPicker
              projects={projects}
              value={data.projectId ?? null}
              onChange={(projectId) => void updateTask({ id: taskId, projectId })}
            />
          )}
          <AssigneePicker
            people={people}
            value={data.assigneeId ?? null}
            onChange={(assigneeId) => void updateTask({ id: taskId, assigneeId })}
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[12px] font-semibold text-muted-strong">Attachments</span>
            <label className="cursor-pointer text-[12px] font-medium text-accent hover:text-accent-hover">
              {uploading ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 size={12} className="animate-spin" /> Uploading…
                </span>
              ) : (
                "Add photo"
              )}
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  if (e.target.files) void uploadFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </div>

          {data.attachments.length > 0 && (
            <div className="mb-2.5 grid grid-cols-4 gap-2">
              {data.attachments.map(
                (a) =>
                  a.url && (
                    <div
                      key={a.id}
                      className="group relative aspect-square overflow-hidden rounded-lg border border-border bg-surface-hover"
                    >
                      <button
                        type="button"
                        onClick={() => setViewerId(a.id)}
                        className="block h-full w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
                        aria-label="View attachment"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={a.previewUrl ?? a.url}
                          alt=""
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
                        />
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition-all group-hover:bg-black/25 group-hover:opacity-100">
                          <ZoomIn size={18} />
                        </span>
                      </button>
                      <HoldButton
                        variant="quiet"
                        size="icon"
                        onConfirm={() => removeAttachment(a.id)}
                        disabled={lastPhotoLocked}
                        title={
                          lastPhotoLocked
                            ? "Add a title before removing the last photo"
                            : "Hold to remove attachment"
                        }
                        aria-label="Hold to remove attachment"
                        className="absolute! right-1 top-1 size-6! rounded-md! bg-black/60! text-white! opacity-0 group-hover:opacity-100 focus-visible:opacity-100 disabled:opacity-0! disabled:group-hover:opacity-40! [@media(hover:none)]:size-7! [@media(hover:none)]:opacity-100 [@media(hover:none)]:disabled:opacity-40!"
                      >
                        <X size={12} />
                      </HoldButton>
                    </div>
                  ),
              )}
            </div>
          )}

          <label
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-4 text-center transition-all ${
              isDragOver
                ? "border-accent bg-accent-soft/40 ring-2 ring-accent/30"
                : "border-border hover:border-border-strong hover:bg-surface-hover/50"
            }`}
          >
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                if (e.target.files) void uploadFiles(e.target.files);
                e.target.value = "";
              }}
            />
            {uploading ? (
              <div className="flex items-center gap-2 text-[12px] font-medium text-accent">
                <Loader2 size={16} className="animate-spin" />
                <span>Uploading image…</span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5 text-muted">
                <UploadCloud size={20} className={isDragOver ? "text-accent" : "text-muted"} />
                <p className="text-[12px]">
                  <span className="font-medium text-foreground">Click to upload</span> or drag & drop images
                </p>
                <p className="text-[11px] text-muted">
                  or just paste one <span className="font-mono">(Ctrl+V / ⌘V)</span>
                </p>
              </div>
            )}
          </label>
        </div>

        <div>
          <span className="mb-2 block text-[12px] font-semibold text-muted-strong">
            Subtasks
            {data.subtasks.length > 0 && (
              <span className="ml-1.5 font-mono font-normal tabular-nums text-muted">
                {data.subtasks.filter((s) => s.done).length}/{data.subtasks.length}
              </span>
            )}
          </span>
          <div className="space-y-0.5">
            {data.subtasks.map((s) => (
              <SubtaskRow
                key={s._id}
                subtask={s}
                people={people}
                onToggle={(done) => void updateSubtask({ id: s._id, done })}
                onChangeText={(text) => void updateSubtask({ id: s._id, text })}
                onChangeAssignee={(assigneeId) =>
                  void updateSubtask({ id: s._id, assigneeId })
                }
                onDelete={() => void removeSubtask({ id: s._id })}
              />
            ))}
          </div>
          <div className="mt-1 flex items-center gap-2 px-1.5 py-1">
            <Plus size={14} className="shrink-0 text-muted" />
            <input
              value={newSubtask}
              onChange={(e) => setNewSubtask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void addSubtask();
                }
              }}
              placeholder="Add a subtask…"
              className="flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted"
            />
          </div>
        </div>
      </div>

      <section className="border-t border-border px-5 pb-5 pt-4" aria-label="Comments">
        <CommentThread target={{ kind: "task", id: taskId }} />
      </section>

      <div className="flex items-center justify-between border-t border-border px-5 py-3">
        <HoldButton
          variant="quiet"
          size="sm"
          onConfirm={() => {
            void removeTask({ id: taskId });
            onClose();
          }}
          aria-label="Hold to delete task"
          title="Press and hold to delete the task, its subtasks and attachments"
          className="-ml-3 text-danger!"
        >
          <Trash2 size={13} /> Delete task
        </HoldButton>
        <Button size="sm" onClick={onClose}>
          Done
        </Button>
      </div>

      <ImageLightbox
        images={viewerImages}
        index={viewerIndex >= 0 ? viewerIndex : null}
        onIndexChange={(i) => setViewerId(viewerImages[i]?.id ?? null)}
        onClose={() => setViewerId(null)}
      />
    </div>
  );
}

function SubtaskRow({
  subtask,
  people,
  onToggle,
  onChangeText,
  onChangeAssignee,
  onDelete,
}: {
  subtask: SubtaskDetail;
  people: Person[];
  onToggle: (done: boolean) => void;
  onChangeText: (text: string) => void;
  onChangeAssignee: (id: Id<"people"> | null) => void;
  onDelete: () => void;
}) {
  const [text, setText] = useState(subtask.text);
  // Follow edits made elsewhere (adjusting state during render instead of in an effect).
  const [syncedText, setSyncedText] = useState(subtask.text);
  if (syncedText !== subtask.text) {
    setSyncedText(subtask.text);
    setText(subtask.text);
  }

  return (
    <div className="group flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-surface-hover">
      <button
        onClick={() => onToggle(!subtask.done)}
        className="shrink-0 text-muted transition-colors hover:text-accent"
        aria-label="Toggle done"
      >
        {subtask.done ? <CheckSquare size={15} className="text-accent" /> : <Square size={15} />}
      </button>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const trimmed = text.trim();
          if (trimmed && trimmed !== subtask.text) onChangeText(trimmed);
          else setText(subtask.text);
        }}
        className={`flex-1 bg-transparent text-[13px] outline-none ${
          subtask.done ? "text-muted line-through" : "text-foreground"
        }`}
      />
      <AssigneePicker
        people={people}
        value={subtask.assigneeId ?? null}
        onChange={onChangeAssignee}
        compact
      />
      <HoldButton
        variant="quiet"
        size="icon"
        onConfirm={onDelete}
        aria-label="Hold to delete subtask"
        title="Hold to delete subtask"
        className="size-6! shrink-0 rounded-md! opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <X size={13} />
      </HoldButton>
    </div>
  );
}
