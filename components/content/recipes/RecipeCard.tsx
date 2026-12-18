"use client";

import { memo } from "react";
import { AudioLines, ChefHat, FileIcon } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { firstName } from "@/lib/identity";
import { fileKind } from "@/lib/upload";
import { fullDate, relativeTime } from "../references/time";
import { RecipeItem, RecipeResult, recipeMedium, recipeNumber } from "./shared";

/** The cover of a recipe: its first result, cropped to the card. */
export function ResultThumb({
  result,
  className = "",
}: {
  result: RecipeResult | undefined;
  className?: string;
}) {
  const src = result?.previewUrl ?? result?.url;
  const kind = result?.contentType?.startsWith("audio/") ? "audio" : fileKind(result?.contentType);
  if (!result || !src) {
    return (
      <div className={`flex items-center justify-center text-muted ${className}`}>
        <ChefHat size={28} strokeWidth={1.5} />
      </div>
    );
  }
  if (kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" draggable={false} className={`object-cover ${className}`} />;
  }
  if (kind === "video") {
    return (
      <video
        src={`${result.url}#t=0.1`}
        muted
        playsInline
        preload="metadata"
        className={`object-cover ${className}`}
      />
    );
  }
  const Icon = kind === "audio" ? AudioLines : FileIcon;
  return (
    <div className={`flex items-center justify-center text-muted ${className}`}>
      <Icon size={28} strokeWidth={1.5} />
    </div>
  );
}

export const RecipeCard = memo(function RecipeCard({
  recipe,
  number,
  now,
  onOpen,
}: {
  recipe: RecipeItem;
  number: number;
  now: number;
  onOpen: (recipe: RecipeItem) => void;
}) {
  const medium = recipeMedium(recipe);
  const chips = [...recipe.tools.map((t) => t.name), ...(recipe.model ? [recipe.model] : [])];

  return (
    <button
      type="button"
      onClick={() => onOpen(recipe)}
      className="group animate-fade-up card-shadow flex w-full flex-col overflow-hidden rounded-2xl border border-border bg-surface text-left transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lg hover:shadow-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 active:translate-y-0 active:scale-[0.99]"
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-background">
        <ResultThumb
          result={recipe.results[0]}
          className="size-full transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/50 to-transparent" />
        <span className="absolute left-2.5 top-2.5 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[10.5px] font-medium tracking-wide text-white backdrop-blur-sm">
          No. {recipeNumber(number)}
        </span>
        {medium && (
          <span className="absolute right-2.5 top-2.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10.5px] font-medium text-white/90 backdrop-blur-sm">
            {medium}
          </span>
        )}
        {recipe.results.length > 1 && (
          <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[10.5px] text-white/90 backdrop-blur-sm">
            {recipe.results.length} results
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 px-3.5 pb-3.5 pt-3">
        <h3 className="font-heading text-[15.5px] font-bold leading-snug text-foreground [font-stretch:105%]">
          {recipe.title}
        </h3>
        {recipe.summary && (
          <p className="line-clamp-2 text-[12.5px] leading-relaxed text-muted-strong">
            {recipe.summary}
          </p>
        )}
        {chips.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {chips.map((chip, i) => (
              <span
                key={`${chip}-${i}`}
                className="rounded-md border border-border bg-surface-raised px-1.5 py-0.5 font-mono text-[10.5px] text-muted-strong"
              >
                {chip}
              </span>
            ))}
          </div>
        )}
        <div className="mt-auto flex items-center gap-1.5 pt-1 text-[11.5px] text-muted">
          {recipe.addedBy && (
            <>
              <Avatar name={recipe.addedBy.name} size="xs" className="ring-0" />
              <span className="truncate font-medium text-muted-strong">
                {firstName(recipe.addedBy.name)}
              </span>
              <span>·</span>
            </>
          )}
          <span className="shrink-0 font-mono text-[10.5px]" title={fullDate(recipe._creationTime)}>
            {relativeTime(recipe._creationTime, now)}
          </span>
        </div>
      </div>
    </button>
  );
});
