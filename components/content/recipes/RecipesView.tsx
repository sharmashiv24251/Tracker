"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { ChefHat, Plus, Sparkles } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/Button";
import { useNow } from "../references/time";
import { RecipeCard } from "./RecipeCard";
import { RecipeDetail } from "./RecipeDetail";
import { RecipeForm, RecipeFormMode } from "./RecipeForm";
import { RecipeItem } from "./shared";

const GRID = "grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr))]";

/**
 * Recipes: how the things we were happy with were made (tools, model, settings, prompt), so
 * anyone can make them again or learn from them.
 */
export function RecipesView() {
  const recipes = useQuery(api.recipes.list);
  const now = useNow();
  const [openId, setOpenId] = useState<Id<"recipes"> | null>(null);
  const [form, setForm] = useState<{ key: number; mode: RecipeFormMode } | null>(null);
  const formKey = useRef(0);

  // Numbered in the order they were added: the first recipe is No. 01.
  const numbers = useMemo(() => {
    const map = new Map<Id<"recipes">, number>();
    const list = recipes ?? [];
    list.forEach((r, i) => map.set(r._id, list.length - i));
    return map;
  }, [recipes]);

  const openForm = useCallback((mode: RecipeFormMode) => {
    formKey.current += 1;
    setForm({ key: formKey.current, mode });
  }, []);
  const openRecipe = useCallback((r: RecipeItem) => setOpenId(r._id), []);
  const closeRecipe = useCallback(() => setOpenId(null), []);

  const loading = recipes === undefined;
  const count = recipes?.length ?? 0;
  const open = openId ? recipes?.find((r) => r._id === openId) : undefined;

  return (
    <div className="relative flex flex-1 flex-col md:min-h-0">
      <div className="flex flex-1 flex-col px-4 pb-8 sm:px-6 md:min-h-0 md:overflow-y-auto">
        <div className="flex items-center gap-3 pb-3">
          <div className="min-w-0 flex-1 text-[13px] text-muted">
            {loading ? (
              <span className="inline-block h-3.5 w-24 animate-pulse rounded bg-surface-hover align-middle" />
            ) : (
              <span>
                <span className="font-mono font-medium tabular-nums text-foreground">{count}</span>{" "}
                {count === 1 ? "recipe" : "recipes"}
                <span className="hidden lg:inline"> · how we made the good stuff, step by step</span>
              </span>
            )}
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => openForm({ kind: "new" })}
            className="shrink-0"
          >
            <Plus size={14} />
            New recipe
          </Button>
        </div>

        {loading ? (
          <div className={GRID} aria-busy="true" aria-label="Loading recipes">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="overflow-hidden rounded-2xl border border-border bg-surface"
                style={{ opacity: 1 - i * 0.3 }}
              >
                <div className="aspect-[4/5] animate-pulse bg-surface-hover" />
                <div className="space-y-2 p-3.5">
                  <div className="h-3.5 w-3/4 animate-pulse rounded bg-surface-hover" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-surface-hover" />
                </div>
              </div>
            ))}
          </div>
        ) : count === 0 ? (
          <EmptyState onAdd={() => openForm({ kind: "new" })} />
        ) : (
          <div className={GRID}>
            {recipes.map((recipe) => (
              <RecipeCard
                key={recipe._id}
                recipe={recipe}
                number={numbers.get(recipe._id) ?? 0}
                now={now}
                onOpen={openRecipe}
              />
            ))}
            <AddCard onAdd={() => openForm({ kind: "new" })} />
          </div>
        )}
      </div>

      {openId && (
        <RecipeDetail
          key={openId}
          id={openId}
          fallback={open}
          number={numbers.get(openId) ?? 0}
          onClose={closeRecipe}
          onEdit={(recipe) => openForm({ kind: "edit", recipe })}
          onTemplate={(recipe) => {
            setOpenId(null);
            openForm({ kind: "template", recipe });
          }}
        />
      )}

      {form && (
        <RecipeForm
          key={form.key}
          mode={form.mode}
          onClose={() => setForm(null)}
          onSaved={(id) => {
            setForm(null);
            setOpenId(id);
          }}
        />
      )}
    </div>
  );
}

/** Last tile of the grid: a nudge to write the next one. */
function AddCard({ onAdd }: { onAdd: () => void }) {
  return (
    <button
      type="button"
      onClick={onAdd}
      className="group flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border-strong px-6 py-10 text-center transition-colors hover:border-accent/50 hover:bg-surface/60"
    >
      <span className="flex size-10 items-center justify-center rounded-full border border-border bg-surface text-muted-strong transition-[transform,color] duration-200 group-hover:-translate-y-0.5 group-hover:text-accent">
        <Plus size={18} />
      </span>
      <span className="space-y-1">
        <span className="block font-heading text-[15px] font-bold text-foreground [font-stretch:105%]">
          Made something good?
        </span>
        <span className="block text-[12.5px] leading-relaxed text-muted">
          Write down how, so the next person can make it too.
        </span>
      </span>
    </button>
  );
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-1 items-start justify-center pt-2 md:items-center md:pt-0">
      <button
        type="button"
        onClick={onAdd}
        className="group flex w-full max-w-xl flex-col items-center gap-4 rounded-2xl border-2 border-dashed border-border-strong px-6 py-12 text-center transition-colors hover:border-accent/50 hover:bg-surface/60 sm:py-16"
      >
        <span className="flex size-12 items-center justify-center rounded-full border border-border bg-surface text-accent transition-transform duration-200 group-hover:-translate-y-0.5">
          <ChefHat size={22} />
        </span>
        <div className="space-y-1.5">
          <div className="font-heading text-[18px] font-bold text-foreground [font-stretch:105%]">
            No recipes yet
          </div>
          <p className="mx-auto max-w-sm text-[13px] leading-relaxed text-muted">
            Made an image, a video or a voice-over you were happy with? Save the tools, model,
            settings and prompt here so anyone can make it again.
          </p>
        </div>
        <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[13px] font-medium text-accent-foreground shadow-sm shadow-accent/20 transition-colors group-hover:bg-accent-hover">
          <Sparkles size={14} />
          Write the first recipe
        </span>
      </button>
    </div>
  );
}
