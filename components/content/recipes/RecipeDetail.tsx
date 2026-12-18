"use client";

import { ReactNode, useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { AudioLines, CopyPlus, FileIcon, Loader2, Maximize2, Pencil, Trash2, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Avatar } from "@/components/ui/Avatar";
import { HoldButton } from "@/components/ui/HoldButton";
import { ImageLightbox, LightboxImage } from "@/components/ImageLightbox";
import { DownloadButton } from "@/components/comments/CommentImages";
import { firstName } from "@/lib/identity";
import { fileKind } from "@/lib/upload";
import { ModalShell } from "../references/ModalShell";
import { fullDate, relativeTime, useNow } from "../references/time";
import { CopyButton } from "./CopyButton";
import {
  RecipeItem,
  RecipeResult,
  recipeMedium,
  recipeNumber,
  recipeToMarkdown,
  wordCount,
} from "./shared";

const iconBtn =
  "inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground";
const textBtn =
  "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground";

function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-center gap-2">
        <h3 className="font-mono text-[10.5px] font-medium uppercase tracking-[0.14em] text-muted">
          {title}
        </h3>
        <div className="h-px flex-1 bg-border" />
        {aside}
      </div>
      {children}
    </section>
  );
}

function resultKind(r: RecipeResult): "image" | "video" | "audio" | "file" {
  if (r.contentType?.startsWith("audio/")) return "audio";
  return fileKind(r.contentType);
}

/** The selected result, as large as the pane allows. */
function ResultStage({
  result,
  onExpand,
}: {
  result: RecipeResult | undefined;
  onExpand: () => void;
}) {
  if (!result?.url) {
    return <div className="text-[13px] text-muted">No result attached</div>;
  }
  const kind = resultKind(result);
  if (kind === "image") {
    return (
      <button
        type="button"
        onClick={onExpand}
        className="group relative flex max-h-full min-h-0 cursor-zoom-in items-center justify-center"
        aria-label="View full size"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={result.previewUrl ?? result.url}
          alt=""
          draggable={false}
          className="max-h-[60dvh] w-auto max-w-full rounded-xl object-contain shadow-2xl shadow-black/40 md:max-h-[calc(min(92dvh,900px)-9rem)]"
        />
        <span className="absolute right-2.5 top-2.5 flex size-8 items-center justify-center rounded-lg bg-black/60 text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100">
          <Maximize2 size={14} />
        </span>
      </button>
    );
  }
  if (kind === "video") {
    return (
      <video
        src={result.url}
        controls
        playsInline
        className="max-h-[60dvh] max-w-full rounded-xl md:max-h-[calc(min(92dvh,900px)-9rem)]"
      />
    );
  }
  if (kind === "audio") {
    return (
      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-6">
        <AudioLines size={32} className="text-accent" />
        <div className="truncate text-[13px] text-muted-strong">{result.name ?? "Audio"}</div>
        <audio src={result.url} controls className="w-full" />
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface p-8 text-muted-strong">
      <FileIcon size={32} />
      <div className="text-[13px]">{result.name ?? "File"}</div>
    </div>
  );
}

/** One recipe, read like a recipe card: the result on the left, how to make it on the right. */
export function RecipeDetail({
  id,
  fallback,
  number,
  onClose,
  onEdit,
  onTemplate,
}: {
  id: Id<"recipes">;
  /** The item from the already-loaded list, shown while `recipes.get` loads. */
  fallback?: RecipeItem;
  number: number;
  onClose: () => void;
  onEdit: (recipe: RecipeItem) => void;
  onTemplate: (recipe: RecipeItem) => void;
}) {
  const data = useQuery(api.recipes.get, { id });
  const remove = useMutation(api.recipes.remove);
  const now = useNow();
  const [selected, setSelected] = useState(0);
  const [lightbox, setLightbox] = useState<number | null>(null);

  // Deleted (here or by someone else): close quietly.
  useEffect(() => {
    if (data === null) onClose();
  }, [data, onClose]);

  if (data === null) return null;
  const recipe = data ?? fallback;
  if (!recipe) {
    return (
      <ModalShell onClose={onClose} label="Recipe" panelClassName="max-w-6xl h-[min(92dvh,900px)]">
        <div className="flex flex-1 items-center justify-center text-muted">
          <Loader2 size={18} className="animate-spin" />
        </div>
      </ModalShell>
    );
  }

  const results = recipe.results;
  const current = results[Math.min(selected, Math.max(0, results.length - 1))];
  const medium = recipeMedium(recipe);
  // The lightbox shows images and videos; its index maps back to `results`.
  const viewable = results.filter(
    (r) => r.url && (resultKind(r) === "image" || resultKind(r) === "video"),
  );
  const lightboxImages: LightboxImage[] = viewable.map((r) => ({
    id: String(r.id),
    url: r.url!,
    fileId: r.id,
    kind: resultKind(r) === "video" ? "video" : "image",
  }));

  const header = (className: string) => (
    <div className={`shrink-0 items-center gap-0.5 border-b border-border px-3 py-2 ${className}`}>
      <div className="flex min-w-0 flex-1 items-center gap-2 px-1 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
        <span className="shrink-0 whitespace-nowrap text-accent">Recipe {recipeNumber(number)}</span>
        {medium && (
          <>
            <span className="hidden sm:inline">·</span>
            <span className="hidden truncate sm:inline">{medium}</span>
          </>
        )}
      </div>
      <CopyButton
        text={recipeToMarkdown(recipe)}
        label="Copy recipe"
        labelClassName="hidden sm:inline"
        className={textBtn}
      />
      <button
        type="button"
        onClick={() => onTemplate(recipe)}
        className={iconBtn}
        title="Start a new recipe from this one"
        aria-label="Use as template"
      >
        <CopyPlus size={14} />
      </button>
      <button
        type="button"
        onClick={() => onEdit(recipe)}
        className={iconBtn}
        title="Edit"
        aria-label="Edit recipe"
      >
        <Pencil size={14} />
      </button>
      <HoldButton
        onConfirm={() => {
          onClose();
          void remove({ id: recipe._id });
        }}
        variant="quiet"
        size="icon"
        title="Hold to delete"
        aria-label="Hold to delete recipe"
      >
        <Trash2 size={14} />
      </HoldButton>
      <button type="button" onClick={onClose} className={iconBtn} aria-label="Close">
        <X size={16} />
      </button>
    </div>
  );

  return (
    <>
      <ModalShell
        onClose={onClose}
        label={recipe.title}
        panelClassName="max-w-6xl max-h-[calc(100dvh-1rem)] md:h-[min(92dvh,900px)] md:max-h-none"
        escDisabled={lightbox !== null}
      >
        {header("flex md:hidden")}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
          {/* The result */}
          <div className="flex shrink-0 flex-col items-center justify-center gap-3 bg-background p-4 sm:p-6 md:min-w-0 md:flex-1 md:shrink">
            <ResultStage
              result={current}
              onExpand={() => {
                const i = viewable.indexOf(current);
                if (i >= 0) setLightbox(i);
              }}
            />
            {current?.url && (
              <div className="flex items-center gap-1">
                <DownloadButton
                  fileId={current.id}
                  url={current.url}
                  label="Download original"
                  showLabel
                  className={textBtn}
                />
              </div>
            )}
            {results.length > 1 && (
              <div className="flex max-w-full gap-2 overflow-x-auto no-scrollbar p-0.5">
                {results.map((r, i) => (
                  <button
                    key={String(r.id)}
                    type="button"
                    onClick={() => setSelected(i)}
                    aria-label={`Result ${i + 1}`}
                    aria-pressed={r === current}
                    className={`size-14 shrink-0 overflow-hidden rounded-lg border-2 transition-colors ${
                      r === current ? "border-accent" : "border-transparent opacity-60 hover:opacity-100"
                    }`}
                  >
                    {resultKind(r) === "image" && (r.previewUrl ?? r.url) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.previewUrl ?? r.url ?? ""} alt="" className="size-full object-cover" />
                    ) : (
                      <span className="flex size-full items-center justify-center bg-surface font-mono text-[11px] text-muted">
                        {i + 1}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* How to make it */}
          <div className="flex flex-col border-t border-border md:w-[460px] md:shrink-0 md:border-l md:border-t-0">
            {header("hidden md:flex")}
            <div className="space-y-6 px-5 py-5 md:min-h-0 md:flex-1 md:overflow-y-auto">
              <div className="space-y-2">
                <h2 className="font-heading text-[24px] font-bold leading-tight text-foreground [font-stretch:105%]">
                  {recipe.title}
                </h2>
                {recipe.summary && (
                  <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-muted-strong">
                    {recipe.summary}
                  </p>
                )}
                <div className="flex items-center gap-1.5 pt-1 text-[12px] text-muted">
                  {recipe.addedBy && (
                    <>
                      <Avatar name={recipe.addedBy.name} size="xs" className="ring-0" />
                      <span className="font-medium text-muted-strong">
                        {firstName(recipe.addedBy.name)}
                      </span>
                      <span>·</span>
                    </>
                  )}
                  <span className="font-mono text-[11px]" title={fullDate(recipe._creationTime)}>
                    {relativeTime(recipe._creationTime, now)}
                  </span>
                </div>
              </div>

              {(recipe.tools.length > 0 || recipe.model) && (
                <Section title="Ingredients">
                  <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                    {recipe.tools.map((tool, i) => (
                      <li key={i} className="flex items-baseline gap-3 px-3.5 py-2.5">
                        <span className="shrink-0 text-[13px] font-semibold text-foreground">
                          {tool.name}
                        </span>
                        {tool.use && (
                          <span className="min-w-0 text-[12.5px] leading-snug text-muted">
                            {tool.use}
                          </span>
                        )}
                      </li>
                    ))}
                    {recipe.model && (
                      <li className="flex items-center gap-3 px-3.5 py-2.5">
                        <span className="shrink-0 text-[13px] text-muted">Model</span>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-foreground">
                          {recipe.model}
                        </span>
                        {recipe.modelId && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-background py-0.5 pl-1.5 pr-1 font-mono text-[11px] text-muted-strong">
                            {recipe.modelId}
                            <CopyButton
                              text={recipe.modelId}
                              label="Copy model id"
                              iconOnly
                              className="rounded p-0.5 text-muted hover:text-foreground"
                            />
                          </span>
                        )}
                      </li>
                    )}
                  </ul>
                </Section>
              )}

              {recipe.settings.length > 0 && (
                <Section title="Settings">
                  <dl className="grid grid-cols-2 gap-2">
                    {recipe.settings.map((s, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-border bg-surface px-3 py-2.5"
                      >
                        <dt className="text-[11px] text-muted">{s.label}</dt>
                        <dd className="mt-0.5 font-mono text-[13px] font-medium text-foreground">
                          {s.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </Section>
              )}

              {recipe.inputs && (
                <Section title="Inputs">
                  <p className="whitespace-pre-line text-[13px] leading-relaxed text-muted-strong">
                    {recipe.inputs}
                  </p>
                </Section>
              )}

              {recipe.prompt && (
                <Section
                  title="Prompt"
                  aside={
                    <span className="font-mono text-[10.5px] text-muted">
                      {wordCount(recipe.prompt)} words
                    </span>
                  }
                >
                  <div className="overflow-hidden rounded-xl border border-border bg-background">
                    <div className="flex items-center justify-end border-b border-border px-1.5 py-1">
                      <CopyButton
                        text={recipe.prompt}
                        label="Copy prompt"
                        className="h-7 rounded-md px-2 text-[12px] font-medium text-muted-strong hover:bg-surface-hover hover:text-foreground"
                      />
                    </div>
                    <p className="whitespace-pre-wrap px-3.5 py-3 font-mono text-[12.5px] leading-[1.7] text-foreground/90 selection:bg-accent-soft">
                      {recipe.prompt}
                    </p>
                  </div>
                </Section>
              )}

              {recipe.steps.length > 0 && (
                <Section title="Method">
                  <ol className="space-y-3">
                    {recipe.steps.map((step, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-[11px] font-semibold text-accent">
                          {i + 1}
                        </span>
                        <p className="min-w-0 whitespace-pre-line pt-0.5 text-[13px] leading-relaxed text-foreground">
                          {step}
                        </p>
                      </li>
                    ))}
                  </ol>
                </Section>
              )}

              {recipe.notes && (
                <Section title="Good to know">
                  <p className="whitespace-pre-line rounded-xl border border-status-hold/25 bg-status-hold-bg/60 px-3.5 py-3 text-[13px] leading-relaxed text-muted-strong">
                    {recipe.notes}
                  </p>
                </Section>
              )}
            </div>
          </div>
        </div>
      </ModalShell>
      <ImageLightbox
        images={lightboxImages}
        index={lightbox}
        onIndexChange={setLightbox}
        onClose={() => setLightbox(null)}
      />
    </>
  );
}
