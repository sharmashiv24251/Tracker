"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import {
  AlertCircle,
  AudioLines,
  FileIcon,
  Loader2,
  Plus,
  Star,
  Upload,
  X,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/Button";
import { useIdentity } from "@/lib/identity";
import { FileRef, fileKind, useUpload, validateUpload } from "@/lib/upload";
import { ModalShell } from "../references/ModalShell";
import { filesFrom } from "../references/ReferenceComposer";
import { RecipeItem, SETTING_SUGGESTIONS, wordCount } from "./shared";

export type RecipeFormMode =
  | { kind: "new" }
  | { kind: "edit"; recipe: RecipeItem }
  /** A new recipe that starts from another one (everything but the name and results). */
  | { kind: "template"; recipe: RecipeItem };

const MAX_RESULTS = 12;

type Slot = {
  key: string;
  fileId: FileRef | null;
  /** Display URL: the stored preview, or a local object URL while uploading. */
  url: string | null;
  contentType: string;
  name: string;
  progress: number | null;
  error: string | null;
};

type Tool = { name: string; use: string };
type Setting = { label: string; value: string };

let slotSeq = 0;
const nextKey = () => `slot-${++slotSeq}`;

function initial(mode: RecipeFormMode) {
  const r = mode.kind === "new" ? null : mode.recipe;
  return {
    title: mode.kind === "edit" ? r!.title : "",
    summary: r?.summary ?? "",
    tools: r?.tools.map((t) => ({ name: t.name, use: t.use ?? "" })) ?? [{ name: "", use: "" }],
    model: r?.model ?? "",
    modelId: r?.modelId ?? "",
    settings: r?.settings.map((s) => ({ ...s })) ?? [],
    inputs: r?.inputs ?? "",
    prompt: r?.prompt ?? "",
    steps: r?.steps.length ? [...r.steps] : [""],
    notes: r?.notes ?? "",
    slots:
      mode.kind === "edit"
        ? mode.recipe.results.map<Slot>((res) => ({
            key: nextKey(),
            fileId: res.id,
            url: res.previewUrl ?? res.url,
            contentType: res.contentType ?? "",
            name: res.name ?? "",
            progress: null,
            error: null,
          }))
        : [],
  };
}

const inputClass =
  "w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px] text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-muted focus:border-accent/60 focus:ring-2 focus:ring-accent/20";

function autoGrow(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + 2}px`;
}

function TextArea({
  value,
  onChange,
  className = "",
  ...props
}: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> & {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <textarea
      ref={autoGrow}
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
        autoGrow(e.target);
      }}
      className={`${inputClass} resize-none leading-relaxed ${className}`}
      {...props}
    />
  );
}

function Field({
  label,
  hint,
  aside,
  children,
}: {
  label: string;
  hint?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline gap-2">
        <span className="text-[12.5px] font-medium text-foreground">{label}</span>
        {hint && <span className="min-w-0 truncate text-[12px] text-muted">{hint}</span>}
        {aside && <span className="ml-auto shrink-0">{aside}</span>}
      </div>
      {children}
    </div>
  );
}

function Group({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2.5">
        <span className="flex size-6 items-center justify-center rounded-full bg-accent-soft font-mono text-[11px] font-semibold text-accent">
          {n}
        </span>
        <h3 className="font-heading text-[15px] font-bold text-foreground [font-stretch:105%]">
          {title}
        </h3>
      </div>
      <div className="space-y-4 sm:pl-[34px]">{children}</div>
    </section>
  );
}

function RemoveRow({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
    >
      <X size={14} />
    </button>
  );
}

function AddRow({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12.5px] font-medium text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground"
    >
      <Plus size={13} />
      {children}
    </button>
  );
}

function SlotPreview({ slot }: { slot: Slot }) {
  const kind = slot.contentType.startsWith("audio/") ? "audio" : fileKind(slot.contentType);
  if (kind === "image" && slot.url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={slot.url} alt="" className="size-full object-cover" />;
  }
  if (kind === "video" && slot.url) {
    return <video src={slot.url} muted playsInline preload="metadata" className="size-full object-cover" />;
  }
  const Icon = kind === "audio" ? AudioLines : FileIcon;
  return (
    <span className="flex size-full flex-col items-center justify-center gap-1 px-2 text-muted">
      <Icon size={20} />
      <span className="w-full truncate text-center text-[10px]">{slot.name}</span>
    </span>
  );
}

/** Write, edit or copy a recipe. */
export function RecipeForm({
  mode,
  onClose,
  onSaved,
}: {
  mode: RecipeFormMode;
  onClose: () => void;
  onSaved: (id: Id<"recipes">) => void;
}) {
  const create = useMutation(api.recipes.create);
  const update = useMutation(api.recipes.update);
  const upload = useUpload("recipes");
  const { me } = useIdentity();

  const [init] = useState(() => initial(mode));
  const [title, setTitle] = useState(init.title);
  const [summary, setSummary] = useState(init.summary);
  const [tools, setTools] = useState<Tool[]>(init.tools);
  const [model, setModel] = useState(init.model);
  const [modelId, setModelId] = useState(init.modelId);
  const [settings, setSettings] = useState<Setting[]>(init.settings);
  const [inputs, setInputs] = useState(init.inputs);
  const [prompt, setPrompt] = useState(init.prompt);
  const [steps, setSteps] = useState<string[]>(init.steps);
  const [notes, setNotes] = useState(init.notes);
  const [slots, setSlots] = useState<Slot[]>(init.slots);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [dropping, setDropping] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const objectUrls = useRef<string[]>([]);
  const dirty = useRef(false);

  useEffect(() => {
    const urls = objectUrls.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  // Any edit marks the form dirty, so a stray click outside doesn't lose a half-written recipe.
  const touch = <T,>(set: (v: T) => void) => (v: T) => {
    dirty.current = true;
    set(v);
  };

  const patchSlot = (key: string, patch: Partial<Slot>) =>
    setSlots((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));

  const addFiles = (files: File[]) => {
    if (files.length === 0) return;
    dirty.current = true;
    setError(null);
    const room = MAX_RESULTS - slots.length;
    for (const file of files.slice(0, Math.max(0, room))) {
      const key = nextKey();
      const problem = validateUpload(file, "recipes");
      const local = URL.createObjectURL(file);
      objectUrls.current.push(local);
      setSlots((prev) => [
        ...prev,
        {
          key,
          fileId: null,
          url: local,
          contentType: file.type,
          name: file.name,
          progress: problem ? null : 0,
          error: problem,
        },
      ]);
      if (problem) continue;
      upload(file, (p) => patchSlot(key, { progress: p }))
        .then((res) => patchSlot(key, { fileId: res.fileId, progress: null }))
        .catch((err: unknown) =>
          patchSlot(key, {
            progress: null,
            error: err instanceof Error ? err.message : "Upload failed",
          }),
        );
    }
    if (files.length > room) setError(`A recipe can show at most ${MAX_RESULTS} results`);
  };

  const uploading = slots.some((s) => s.progress !== null);
  const canSave = title.trim().length > 0 && !uploading && !saving;

  const save = async () => {
    if (!canSave) {
      if (!title.trim()) setError("Give the recipe a name");
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      title,
      summary: summary || undefined,
      resultIds: slots.flatMap((s) => (s.fileId && !s.error ? [s.fileId] : [])),
      tools: tools.map((t) => ({ name: t.name, use: t.use || undefined })),
      model: model || undefined,
      modelId: modelId || undefined,
      settings,
      inputs: inputs || undefined,
      prompt: prompt || undefined,
      steps,
      notes: notes || undefined,
    };
    try {
      if (mode.kind === "edit") {
        await update({ id: mode.recipe._id, ...payload });
        onSaved(mode.recipe._id);
      } else {
        onSaved(await create({ ...payload, addedById: me?._id }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message.replace(/^.*Uncaught Error: /, "").split("\n")[0] : "Couldn't save");
      setSaving(false);
    }
  };

  const requestClose = () => {
    if (dirty.current && !saving) setConfirmDiscard(true);
    else onClose();
  };

  const heading =
    mode.kind === "edit" ? "Edit recipe" : mode.kind === "template" ? "New recipe from a copy" : "New recipe";

  return (
    <ModalShell
      onClose={requestClose}
      label={heading}
      panelClassName="max-w-3xl max-h-[calc(100dvh-1rem)] md:max-h-[min(92dvh,920px)]"
      escBlursFields
      escDisabled={confirmDiscard}
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-5 py-3.5">
        <h2 className="min-w-0 flex-1 truncate font-heading text-[16px] font-bold text-foreground [font-stretch:105%]">
          {heading}
        </h2>
        <button
          type="button"
          onClick={requestClose}
          aria-label="Close"
          className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
        >
          <X size={16} />
        </button>
      </div>

      <div
        className="min-h-0 flex-1 space-y-8 overflow-y-auto px-5 py-6"
        onPaste={(e) => {
          const files = filesFrom(e.clipboardData);
          if (files.length > 0) {
            e.preventDefault();
            addFiles(files);
          }
        }}
      >
        <Group n={1} title="What it makes">
          <Field label="Name">
            <input
              autoFocus
              value={title}
              onChange={(e) => touch(setTitle)(e.target.value)}
              placeholder="Founder sticky-note selfie"
              maxLength={200}
              className={`${inputClass} font-medium`}
            />
          </Field>
          <Field label="In one line" hint="What it is and when to use it">
            <TextArea
              rows={2}
              value={summary}
              onChange={touch(setSummary)}
              placeholder="An iPhone selfie of a creator holding a handwritten note over one eye."
            />
          </Field>
          <Field
            label="Results"
            hint="What came out. The first one is the cover"
            aside={<span className="font-mono text-[11px] text-muted">{slots.length}/{MAX_RESULTS}</span>}
          >
            <div
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes("Files")) return;
                e.preventDefault();
                setDropping(true);
              }}
              onDragLeave={() => setDropping(false)}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDropping(false);
                addFiles(filesFrom(e.dataTransfer));
              }}
              className={`grid grid-cols-3 gap-2 rounded-xl border-2 border-dashed p-2 transition-colors sm:grid-cols-5 ${
                dropping ? "border-accent/70 bg-accent-soft/40" : "border-border"
              }`}
            >
              {slots.map((slot, i) => (
                <div
                  key={slot.key}
                  className={`group relative aspect-[4/5] overflow-hidden rounded-lg border bg-background ${
                    slot.error ? "border-danger/60" : i === 0 ? "border-accent/60" : "border-border"
                  }`}
                >
                  <SlotPreview slot={slot} />
                  {slot.progress !== null && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55">
                      <Loader2 size={16} className="animate-spin text-white" />
                      <div className="h-1 w-3/5 overflow-hidden rounded-full bg-white/20">
                        <div
                          className="h-full bg-white transition-[width]"
                          style={{ width: `${Math.round(slot.progress * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}
                  {slot.error && (
                    <div
                      className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/70 p-2 text-center text-[10.5px] leading-snug text-white"
                      title={slot.error}
                    >
                      <AlertCircle size={15} className="text-danger" />
                      <span className="line-clamp-3">{slot.error}</span>
                    </div>
                  )}
                  {i === 0 && !slot.error && (
                    <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">
                      Cover
                    </span>
                  )}
                  <div className="absolute right-1 top-1 flex gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    {i > 0 && !slot.error && (
                      <button
                        type="button"
                        title="Make cover"
                        aria-label="Make cover"
                        onClick={() => {
                          dirty.current = true;
                          setSlots((prev) => [slot, ...prev.filter((s) => s.key !== slot.key)]);
                        }}
                        className="flex size-6 items-center justify-center rounded-md bg-black/65 text-white hover:bg-black/80"
                      >
                        <Star size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Remove"
                      aria-label="Remove result"
                      onClick={() => {
                        dirty.current = true;
                        setSlots((prev) => prev.filter((s) => s.key !== slot.key));
                      }}
                      className="flex size-6 items-center justify-center rounded-md bg-black/65 text-white hover:bg-black/80"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              ))}
              {slots.length < MAX_RESULTS && (
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  className="flex aspect-[4/5] flex-col items-center justify-center gap-1.5 rounded-lg bg-surface text-center text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <Upload size={16} />
                  <span className="px-2 text-[11px] leading-snug">
                    Add, drop
                    <br />
                    or paste
                  </span>
                </button>
              )}
            </div>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept="image/*,video/*,audio/*"
              className="hidden"
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </Field>
        </Group>

        <Group n={2} title="Ingredients">
          <Field label="Tools" hint="Everything you used, and what for">
            <div className="space-y-2">
              {tools.map((tool, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    value={tool.name}
                    onChange={(e) =>
                      touch(setTools)(tools.map((t, j) => (j === i ? { ...t, name: e.target.value } : t)))
                    }
                    placeholder={i === 0 ? "Claude" : "Tool"}
                    aria-label="Tool"
                    className={`${inputClass} !w-[38%] shrink-0 font-medium`}
                  />
                  <input
                    value={tool.use}
                    onChange={(e) =>
                      touch(setTools)(tools.map((t, j) => (j === i ? { ...t, use: e.target.value } : t)))
                    }
                    placeholder={i === 0 ? "Wrote the prompt" : "What it did"}
                    aria-label="What it did"
                    className={`${inputClass} min-w-0 flex-1`}
                  />
                  <RemoveRow
                    label="Remove tool"
                    onClick={() => touch(setTools)(tools.filter((_, j) => j !== i))}
                  />
                </div>
              ))}
              <AddRow onClick={() => touch(setTools)([...tools, { name: "", use: "" }])}>
                Add tool
              </AddRow>
            </div>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Model">
              <input
                value={model}
                onChange={(e) => touch(setModel)(e.target.value)}
                placeholder="Recraft V4.1"
                className={inputClass}
              />
            </Field>
            <Field label="Model id" hint="As the API names it">
              <input
                value={modelId}
                onChange={(e) => touch(setModelId)(e.target.value)}
                placeholder="recraft-v4.1"
                className={`${inputClass} font-mono text-[12.5px]`}
              />
            </Field>
          </div>

          <Field label="Settings">
            <div className="space-y-2">
              {settings.map((s, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    value={s.label}
                    onChange={(e) =>
                      touch(setSettings)(
                        settings.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                      )
                    }
                    placeholder="Setting"
                    aria-label="Setting"
                    className={`${inputClass} !w-[38%] shrink-0`}
                  />
                  <input
                    value={s.value}
                    onChange={(e) =>
                      touch(setSettings)(
                        settings.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)),
                      )
                    }
                    placeholder="Value"
                    aria-label="Value"
                    className={`${inputClass} min-w-0 flex-1 font-mono text-[12.5px]`}
                  />
                  <RemoveRow
                    label="Remove setting"
                    onClick={() => touch(setSettings)(settings.filter((_, j) => j !== i))}
                  />
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-1.5">
                <AddRow onClick={() => touch(setSettings)([...settings, { label: "", value: "" }])}>
                  Add setting
                </AddRow>
                {SETTING_SUGGESTIONS.filter(
                  (label) => !settings.some((s) => s.label.toLowerCase() === label.toLowerCase()),
                )
                  .slice(0, 5)
                  .map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => touch(setSettings)([...settings, { label, value: "" }])}
                      className="h-7 rounded-full border border-border px-2.5 text-[11.5px] text-muted-strong transition-colors hover:border-border-strong hover:bg-surface-hover hover:text-foreground"
                    >
                      + {label}
                    </button>
                  ))}
              </div>
            </div>
          </Field>

          <Field label="Inputs" hint="Reference images, attachments, or none">
            <TextArea
              rows={2}
              value={inputs}
              onChange={touch(setInputs)}
              placeholder="None. The model can't take an image, so this came from the prompt alone."
            />
          </Field>
        </Group>

        <Group n={3} title="Prompt">
          <Field
            label="The exact prompt"
            hint="Paste it as it was sent"
            aside={
              prompt.trim() ? (
                <span className="font-mono text-[11px] text-muted">{wordCount(prompt)} words</span>
              ) : null
            }
          >
            <TextArea
              rows={6}
              value={prompt}
              onChange={touch(setPrompt)}
              placeholder="iPhone front-camera selfie, held a little crooked…"
              className="bg-background font-mono text-[12.5px] leading-[1.7]"
            />
          </Field>
        </Group>

        <Group n={4} title="Method">
          <Field label="Steps" hint="How to make it, in order">
            <div className="space-y-2">
              {steps.map((step, i) => (
                <div key={i} className="flex items-start gap-2">
                  <span className="flex h-9 w-6 shrink-0 items-center justify-center font-mono text-[12px] font-semibold text-accent">
                    {i + 1}
                  </span>
                  <TextArea
                    rows={1}
                    value={step}
                    onChange={(v) => touch(setSteps)(steps.map((s, j) => (j === i ? v : s)))}
                    placeholder={i === 0 ? "Describe the shot to Claude and have it write the prompt." : "Next step"}
                    aria-label={`Step ${i + 1}`}
                  />
                  <RemoveRow
                    label="Remove step"
                    onClick={() => touch(setSteps)(steps.filter((_, j) => j !== i))}
                  />
                </div>
              ))}
              <AddRow onClick={() => touch(setSteps)([...steps, ""])}>Add step</AddRow>
            </div>
          </Field>
          <Field label="Good to know" hint="Edits, retries, what to expect">
            <TextArea
              rows={2}
              value={notes}
              onChange={touch(setNotes)}
              placeholder="Raw output, no edits. Each run gives a similar image, not this exact one."
            />
          </Field>
        </Group>
      </div>

      <div className="flex shrink-0 items-center gap-3 border-t border-border px-5 py-3">
        <div className="min-w-0 flex-1 text-[12px]">
          {error ? (
            <span className="flex items-center gap-1.5 text-danger">
              <AlertCircle size={13} className="shrink-0" />
              <span className="truncate">{error}</span>
            </span>
          ) : uploading ? (
            <span className="text-muted">Uploading results…</span>
          ) : (
            <span className="hidden text-muted sm:inline">
              Only the name is required. Leave out anything that doesn&apos;t apply.
            </span>
          )}
        </div>
        <Button variant="ghost" size="sm" onClick={requestClose}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" onClick={() => void save()} disabled={!canSave}>
          {saving && <Loader2 size={13} className="animate-spin" />}
          {mode.kind === "edit" ? "Save changes" : "Save recipe"}
        </Button>
      </div>

      {confirmDiscard && (
        <div className="animate-overlay-in absolute inset-0 z-10 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="animate-modal-in w-full max-w-sm rounded-2xl border border-border bg-surface-raised p-5 card-shadow-lg">
            <h3 className="text-[15px] font-semibold text-foreground">Discard this recipe?</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
              What you&apos;ve written here hasn&apos;t been saved.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmDiscard(false)} autoFocus>
                Keep writing
              </Button>
              <Button variant="danger" size="sm" onClick={onClose}>
                Discard
              </Button>
            </div>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
