"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ExternalLink, Loader2, RotateCw, Trash2, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Avatar } from "@/components/ui/Avatar";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ImageLightbox } from "@/components/ImageLightbox";
import { DownloadButton } from "@/components/comments/CommentImages";
import { PlatformIcon } from "@/components/ui/PlatformIcon";
import { CampaignPicker } from "@/components/content/campaigns/CampaignPicker";
import { CommentThread } from "@/components/comments/CommentThread";
import { PROVIDER_LABEL } from "@/lib/links";
import { firstName } from "@/lib/identity";
import { DetailMedia } from "./ReferenceMedia";
import { ModalShell } from "./ModalShell";
import { ReferenceDisplay, ReferenceItem, describeReference } from "./shared";
import { fullDate, relativeTime, useNow } from "./time";

/** Grows a textarea to fit its content (works where `field-sizing` isn't supported). */
function autoGrow(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

/**
 * Flat, always-editable text that saves on blur / Enter and reverts on Esc. Follows the stored
 * value while idle; while focused, server updates (e.g. an unfurl landing) never clobber the draft.
 */
function InlineText({
  value,
  placeholder,
  onSave,
  multiline = false,
  className,
  label,
}: {
  value: string;
  placeholder: string;
  onSave: (next: string) => void;
  multiline?: boolean;
  className: string;
  label: string;
}) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  // Adjust state during render: adopt a new stored value only when not being edited.
  const [synced, setSynced] = useState(value);
  if (synced !== value && !editing) {
    setSynced(value);
    setDraft(value);
  }
  const commit = (el: HTMLTextAreaElement) => {
    const next = draft.trim();
    // Compare against the value the edit started from, so an untouched field never overwrites
    // something that arrived from the server meanwhile.
    if (next !== synced.trim()) onSave(next);
    else {
      setSynced(value);
      setDraft(value);
    }
    el.scrollTop = 0;
  };
  return (
    <textarea
      ref={(el) => autoGrow(el)}
      aria-label={label}
      value={draft}
      rows={1}
      placeholder={placeholder}
      onChange={(e) => {
        setDraft(multiline ? e.target.value : e.target.value.replace(/\n/g, " "));
        autoGrow(e.target);
      }}
      onFocus={() => setEditing(true)}
      onBlur={(e) => {
        setEditing(false);
        commit(e.currentTarget);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setDraft(value);
          const el = e.currentTarget;
          requestAnimationFrame(() => {
            autoGrow(el);
            el.blur();
          });
        } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          if (!multiline || e.metaKey || e.ctrlKey) {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }
      }}
      className={`block w-full resize-none overflow-hidden rounded-md bg-transparent px-1.5 py-1 -mx-1.5 outline-none transition-colors placeholder:text-muted hover:bg-surface-hover focus:bg-surface focus:ring-2 focus:ring-accent/20 ${className}`}
    />
  );
}

function DetailHeader({
  item,
  display,
  onRefresh,
  onDelete,
  onClose,
  className,
}: {
  item: ReferenceItem;
  display: ReferenceDisplay;
  onRefresh: () => void;
  onDelete: () => void;
  onClose: () => void;
  className: string;
}) {
  const pending = item.unfurlStatus === "pending";
  const iconBtn =
    "inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50";
  const kindLabel =
    item.kind === "link"
      ? PROVIDER_LABEL[display.provider]
      : item.kind === "video"
        ? "Uploaded video"
        : item.kind === "file"
          ? "Uploaded file"
          : "Uploaded image";
  return (
    <div className={`shrink-0 items-center gap-1 border-b border-border px-3 py-2 ${className}`}>
      <div className="flex min-w-0 flex-1 items-center gap-2 px-1 text-[12px] font-medium text-muted-strong">
        {item.kind === "link" && <PlatformIcon platform={display.provider} size={14} />}
        <span className="truncate">{kindLabel}</span>
      </div>
      {item.url && (
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground"
        >
          <ExternalLink size={13} />
          Open original
        </a>
      )}
      {item.media?.url && !item.url && (
        <DownloadButton
          fileId={item.media.id}
          url={item.media.url}
          label="Download"
          showLabel
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
        />
      )}
      {item.mediaUrl && !item.url && (
        <a
          href={item.mediaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={iconBtn}
          title="Open file in a new tab"
          aria-label="Open file in a new tab"
        >
          <ExternalLink size={14} />
        </a>
      )}
      {item.kind === "link" && (
        <button
          type="button"
          onClick={onRefresh}
          className={iconBtn}
          title={pending ? "Fetching preview…" : "Refresh preview"}
          aria-label="Refresh preview"
        >
          <RotateCw size={14} className={pending ? "animate-spin" : ""} />
        </button>
      )}
      <button
        type="button"
        onClick={onDelete}
        className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger-soft hover:text-danger"
        title="Delete reference"
        aria-label="Delete reference"
      >
        <Trash2 size={14} />
      </button>
      <button type="button" onClick={onClose} className={iconBtn} aria-label="Close">
        <X size={16} />
      </button>
    </div>
  );
}

/** Large two-pane view of one reference: media on the left, details + comments on the right. */
export function ReferenceDetail({
  id,
  fallback,
  onClose,
}: {
  id: Id<"references">;
  /** The item from the already-loaded list, shown while `references.get` loads. */
  fallback?: ReferenceItem;
  onClose: () => void;
}) {
  const data = useQuery(api.references.get, { id });
  const update = useMutation(api.references.update);
  const remove = useMutation(api.references.remove);
  const refresh = useMutation(api.references.refreshPreview);
  const now = useNow();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Deleted (here or by someone else) or a stale link from a notification: close quietly.
  useEffect(() => {
    if (data === null) onClose();
  }, [data, onClose]);

  if (data === null) return null;
  const item = data ?? fallback;
  if (!item) {
    // Same element structure as below, so the shell doesn't re-animate when data arrives.
    return (
      <>
        <ModalShell
          onClose={onClose}
          label="Reference"
          panelClassName="max-w-5xl h-[min(90dvh,860px)]"
        >
          <div className="flex flex-1 items-center justify-center text-muted">
            <Loader2 size={18} className="animate-spin" />
          </div>
        </ModalShell>
      </>
    );
  }
  const display = describeReference(item);

  const header = (className: string) => (
    <DetailHeader
      item={item}
      display={display}
      onRefresh={() => void refresh({ id: item._id }).catch(() => {})}
      onDelete={() => setConfirmOpen(true)}
      onClose={onClose}
      className={className}
    />
  );

  return (
    <>
      <ModalShell
        onClose={onClose}
        label={display.title}
        panelClassName="max-w-5xl max-h-[calc(100dvh-1rem)] md:h-[min(90dvh,860px)] md:max-h-none"
        escDisabled={confirmOpen || lightboxUrl !== null}
        escBlursFields
      >
        {header("flex md:hidden")}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
          {/* Media */}
          <div className="flex shrink-0 items-center justify-center bg-background p-3 sm:p-5 md:min-w-0 md:flex-1 md:shrink md:overflow-auto">
            <DetailMedia item={item} display={display} onOpenImage={setLightboxUrl} />
          </div>

          {/* Details + comments */}
          <div className="flex flex-col border-t border-border md:w-[380px] md:shrink-0 md:border-l md:border-t-0">
            {header("hidden md:flex")}
            <div className="space-y-4 px-4 py-4 md:min-h-0 md:flex-1 md:overflow-y-auto">
              <div className="space-y-1">
                <InlineText
                    label="Title"
                  value={item.title ?? ""}
                  placeholder={display.title}
                  onSave={(next) => void update({ id: item._id, title: next }).catch(() => {})}
                  className="font-heading text-[17px] font-semibold leading-snug text-foreground"
                />
                {item.kind === "link" && (item.authorName || item.siteName || display.host) && (
                  <div className="flex items-center gap-1.5 px-0 text-[12px] text-muted">
                    <span className="truncate">
                      {[item.authorName, item.siteName || display.host].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                )}
                {item.description && (
                  <p className="line-clamp-4 pt-1 text-[12px] leading-relaxed text-muted-strong">
                    {item.description}
                  </p>
                )}
                {item.unfurlStatus === "failed" && (
                  <p className="pt-1 text-[12px] text-muted">
                    {PROVIDER_LABEL[display.provider]} didn&apos;t share a preview for this link.{" "}
                    <button
                      type="button"
                      onClick={() => void refresh({ id: item._id }).catch(() => {})}
                      className="font-medium text-muted-strong underline-offset-2 hover:text-foreground hover:underline"
                    >
                      Try again
                    </button>
                  </p>
                )}
              </div>

              <div>
                <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted">
                  Note
                </div>
                <InlineText
                    label="Note"
                  multiline
                  value={item.note ?? ""}
                  placeholder="Why is this a good reference?"
                  onSave={(next) => void update({ id: item._id, note: next }).catch(() => {})}
                  className="min-h-[2.25rem] whitespace-pre-wrap text-[13px] leading-relaxed text-foreground"
                />
              </div>

              <div className="space-y-2.5 rounded-xl border border-border bg-surface px-3 py-2.5 text-[12px]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted">Filed under</span>
                  <CampaignPicker
                    campaignId={item.campaignId ?? null}
                    projectId={item.campaignProjectId ?? null}
                    onChange={(v) =>
                      void update({
                        id: item._id,
                        campaignId: v.campaignId,
                        campaignProjectId: v.projectId,
                      }).catch(() => {})
                    }
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted">Added</span>
                  <span
                    className="flex min-w-0 items-center gap-1.5 text-muted-strong"
                    title={fullDate(item._creationTime)}
                  >
                    {item.addedBy && (
                      <>
                        <Avatar name={item.addedBy.name} size="xs" className="ring-0" />
                        <span className="truncate font-medium">{firstName(item.addedBy.name)}</span>
                        <span className="text-muted">·</span>
                      </>
                    )}
                    <span className="shrink-0">{relativeTime(item._creationTime, now)}</span>
                  </span>
                </div>
              </div>

              <div className="border-t border-border pt-4">
                <CommentThread target={{ kind: "reference", id: item._id }} />
              </div>
            </div>
          </div>
        </div>
      </ModalShell>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          onClose();
          void remove({ id: item._id });
        }}
        title="Delete this reference?"
        description="It will be removed for everyone, together with its comments. This can't be undone."
      />
      <ImageLightbox
        images={lightboxUrl ? [{ id: item._id, url: lightboxUrl, fileId: item.media?.id }] : []}
        index={lightboxUrl ? 0 : null}
        onIndexChange={() => {}}
        onClose={() => setLightboxUrl(null)}
      />
    </>
  );
}
