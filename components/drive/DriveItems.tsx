"use client";

import { useEffect, useRef, useState } from "react";
import { Folder, FolderOpen, MoreHorizontal, Play } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { formatBytes } from "@/lib/upload";
import {
  Crumb,
  DRAG_TYPE,
  DragPayload,
  DriveItem,
  FileTypeArt,
  FileTypeIcon,
  formatDate,
  itemName,
  mediaKind,
  readDragPayload,
  thumbnailUrl,
} from "./shared";

export type ItemHandlers = {
  onOpen: () => void;
  onMenu: (x: number, y: number) => void;
  onRenameStart: () => void;
  /** New name, or null when renaming was cancelled. */
  onRenameDone: (name: string | null) => void;
  /** Something was dropped onto this folder. */
  onDropItem: (payload: DragPayload) => void;
  /** Search results: jump to the folder a result lives in. */
  onOpenLocation?: (folderId: Crumb["_id"] | null) => void;
};

type Props = ItemHandlers & { item: DriveItem; now: number; renaming: boolean };

// ---------------------------------------------------------------- shared behaviour

function useItemBehaviour(props: Props) {
  const { item, onOpen, onMenu, onRenameStart, onDropItem, renaming } = props;
  const [dropOver, setDropOver] = useState(false);
  const isFolder = item.kind === "folder";
  const selfId = isFolder ? item.folder._id : item.file._id;

  const rootProps = {
    tabIndex: 0,
    draggable: !renaming,
    "data-drive-item": selfId,
    onClick: (e: React.MouseEvent) => {
      if (renaming || (e.target as HTMLElement).closest("[data-no-open]")) return;
      onOpen();
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (renaming || e.target !== e.currentTarget) return;
      if (e.key === "Enter") {
        e.preventDefault();
        onOpen();
      } else if (e.key === "F2") {
        e.preventDefault();
        onRenameStart();
      } else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        onMenu(r.left + 12, r.top + 12);
      }
    },
    onContextMenu: (e: React.MouseEvent) => {
      if (renaming) return;
      e.preventDefault();
      onMenu(e.clientX, e.clientY);
    },
    onDragStart: (e: React.DragEvent) => {
      const payload: DragPayload = isFolder
        ? { kind: "folder", id: item.folder._id }
        : { kind: "file", id: item.file._id };
      e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(payload));
      e.dataTransfer.effectAllowed = "move";
    },
    ...(isFolder
      ? {
          onDragOver: (e: React.DragEvent) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = "move";
            if (!dropOver) setDropOver(true);
          },
          onDragLeave: (e: React.DragEvent) => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
            setDropOver(false);
          },
          onDrop: (e: React.DragEvent) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
            e.preventDefault();
            e.stopPropagation();
            setDropOver(false);
            const payload = readDragPayload(e.dataTransfer);
            if (payload && payload.id !== selfId) onDropItem(payload);
          },
        }
      : {}),
  };

  const menuButton = (className: string) => (
    <button
      type="button"
      data-no-open
      onClick={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        onMenu(r.left, r.bottom + 4);
      }}
      className={`flex size-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:opacity-100 ${className}`}
      aria-label={`More actions for ${itemName(item)}`}
      tabIndex={-1}
    >
      <MoreHorizontal size={16} />
    </button>
  );

  return { rootProps, dropOver, menuButton };
}

function RenameField({
  initial,
  isFile,
  onDone,
  className = "",
}: {
  initial: string;
  isFile: boolean;
  onDone: (name: string | null) => void;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  const [value, setValue] = useState(initial);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    // Select the name without its extension, like Finder / Drive.
    const dot = isFile ? initial.lastIndexOf(".") : -1;
    el.setSelectionRange(0, dot > 0 ? dot : initial.length);
  }, [initial, isFile]);

  const finish = (name: string | null) => {
    if (finished.current) return;
    finished.current = true;
    onDone(name === null || name.trim() === "" || name.trim() === initial ? null : name.trim());
  };

  return (
    <input
      ref={ref}
      data-no-open
      value={value}
      maxLength={255}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(value);
        else if (e.key === "Escape") finish(null);
      }}
      onBlur={() => finish(value)}
      aria-label="New name"
      className={`w-full min-w-0 rounded-md border border-accent bg-surface px-1.5 py-0.5 text-[13px] text-foreground outline-none ring-2 ring-accent/25 ${className}`}
    />
  );
}

/** Loads a video's first frame only once the tile scrolls into view. */
function VideoThumb({ url }: { url: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="relative h-full w-full bg-black/80">
      {visible && (
        <video
          src={`${url}#t=0.1`}
          preload="metadata"
          muted
          playsInline
          className="h-full w-full object-cover"
        />
      )}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-8 items-center justify-center rounded-full bg-black/55 text-white ring-1 ring-white/20">
          <Play size={14} className="ml-0.5" fill="currentColor" />
        </span>
      </span>
    </div>
  );
}

function Thumb({ item }: { item: Extract<DriveItem, { kind: "file" }> }) {
  const f = item.file;
  const thumb = thumbnailUrl(f);
  const kind = mediaKind(f.file.contentType, f.name);
  if (thumb) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={thumb}
        alt=""
        loading="lazy"
        draggable={false}
        className="h-full w-full object-cover"
      />
    );
  }
  if (kind === "video" && f.file.url) return <VideoThumb url={f.file.url} />;
  return <FileTypeArt name={f.name} contentType={f.file.contentType} />;
}

function PathLine({
  path,
  onOpenLocation,
}: {
  path: Crumb[] | undefined;
  onOpenLocation?: ItemHandlers["onOpenLocation"];
}) {
  if (!path || !onOpenLocation) return null;
  const parent = path.at(-1);
  return (
    <button
      type="button"
      data-no-open
      onClick={(e) => {
        e.stopPropagation();
        onOpenLocation(parent?._id ?? null);
      }}
      className="block max-w-full truncate text-left text-[11px] text-muted hover:text-foreground hover:underline"
      title={["Drive", ...path.map((p) => p.name)].join(" › ")}
    >
      in {["Drive", ...path.map((p) => p.name)].join(" › ")}
    </button>
  );
}

// ---------------------------------------------------------------- grid

export function GridTile(props: Props) {
  const { item, renaming, onRenameDone, now } = props;
  const { rootProps, dropOver, menuButton } = useItemBehaviour(props);
  const name = itemName(item);

  if (item.kind === "folder") {
    const f = item.folder;
    return (
      <div
        {...rootProps}
        className={`group relative flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-[color,background-color,border-color,transform] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
          dropOver
            ? "scale-[1.02] border-accent bg-accent-soft ring-2 ring-accent/30"
            : "border-border bg-surface hover:border-border-strong hover:bg-surface-hover"
        }`}
        title={renaming ? undefined : name}
      >
        {dropOver ? (
          <FolderOpen size={20} className="shrink-0 text-accent" fill="currentColor" fillOpacity={0.2} />
        ) : (
          <Folder
            size={20}
            className="shrink-0 text-muted-strong transition-colors group-hover:text-accent"
            fill="currentColor"
            fillOpacity={0.15}
          />
        )}
        <div className="min-w-0 flex-1">
          {renaming ? (
            <RenameField initial={name} isFile={false} onDone={onRenameDone} />
          ) : (
            <div className="truncate text-[13px] font-medium text-foreground">{name}</div>
          )}
          <div className="truncate font-mono text-[11px] text-muted">
            {f.itemCount === 0 ? "empty" : `${f.itemCount} ${f.itemCount === 1 ? "item" : "items"}`}
          </div>
          <PathLine path={item.path} onOpenLocation={props.onOpenLocation} />
        </div>
        {menuButton("opacity-100 sm:opacity-0 sm:group-hover:opacity-100")}
      </div>
    );
  }

  const file = item.file;
  return (
    <div
      {...rootProps}
      className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-border bg-surface transition-[border-color,transform] hover:-translate-y-0.5 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      title={renaming ? undefined : name}
    >
      <div className="aspect-[4/3] w-full overflow-hidden border-b border-border bg-surface-hover">
        <Thumb item={item} />
      </div>
      <div className="flex items-start gap-1 p-2 pr-1">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <RenameField initial={name} isFile onDone={onRenameDone} />
          ) : (
            <div className="line-clamp-2 break-words text-[12.5px] font-medium leading-snug text-foreground">
              {name}
            </div>
          )}
          <div className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-muted">
            {file.file.size !== null ? formatBytes(file.file.size) : "—"} ·{" "}
            {formatDate(file._creationTime, now)}
          </div>
          <PathLine path={item.path} onOpenLocation={props.onOpenLocation} />
        </div>
        {menuButton("-mt-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100")}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- list

export function ListRow(props: Props) {
  const { item, renaming, onRenameDone, now } = props;
  const { rootProps, dropOver, menuButton } = useItemBehaviour(props);
  const name = itemName(item);
  const isFolder = item.kind === "folder";
  const createdBy = isFolder ? item.folder.createdBy : item.file.createdBy;
  const created = isFolder ? item.folder._creationTime : item.file._creationTime;
  const size = isFolder
    ? item.folder.itemCount === 0
      ? "empty"
      : `${item.folder.itemCount} ${item.folder.itemCount === 1 ? "item" : "items"}`
    : item.file.file.size !== null
      ? formatBytes(item.file.file.size)
      : "—";

  return (
    <div
      {...rootProps}
      className={`group flex cursor-pointer items-center gap-3 border-b border-border px-2 py-1.5 last:border-b-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent sm:px-3 ${
        dropOver ? "bg-accent-soft shadow-[inset_2px_0_0_var(--color-accent)]" : "hover:bg-surface-hover"
      }`}
      title={renaming ? undefined : name}
    >
      {isFolder ? (
        <span className="flex size-8 shrink-0 items-center justify-center">
          {dropOver ? (
            <FolderOpen size={20} className="text-accent" fill="currentColor" fillOpacity={0.2} />
          ) : (
            <Folder
              size={20}
              className="text-muted-strong transition-colors group-hover:text-accent"
              fill="currentColor"
              fillOpacity={0.15}
            />
          )}
        </span>
      ) : thumbnailUrl(item.file) ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumbnailUrl(item.file)!}
          alt=""
          loading="lazy"
          draggable={false}
          className="size-8 shrink-0 rounded-md border border-border object-cover"
        />
      ) : (
        <FileTypeIcon name={name} contentType={item.file.file.contentType} />
      )}
      <div className="min-w-0 flex-1">
        {renaming ? (
          <RenameField initial={name} isFile={!isFolder} onDone={onRenameDone} />
        ) : (
          <div className="truncate text-[13px] font-medium text-foreground">{name}</div>
        )}
        <PathLine path={item.path} onOpenLocation={props.onOpenLocation} />
        {/* Phones: size + date under the name. */}
        <div className="truncate font-mono text-[11px] tabular-nums text-muted sm:hidden">
          {size} · {formatDate(created, now)}
        </div>
      </div>
      <div className="hidden w-20 shrink-0 text-right font-mono text-[12px] tabular-nums text-muted sm:block">
        {size}
      </div>
      <div className="hidden w-32 shrink-0 items-center gap-1.5 md:flex">
        {createdBy ? (
          <>
            <Avatar name={createdBy.name} size="xs" />
            <span className="truncate text-[12px] text-muted-strong">{createdBy.name.split(" ")[0]}</span>
          </>
        ) : (
          <span className="text-[12px] text-muted">—</span>
        )}
      </div>
      <div className="hidden w-24 shrink-0 font-mono text-[12px] tabular-nums text-muted sm:block">
        {formatDate(created, now)}
      </div>
      {menuButton("opacity-100 md:opacity-0 md:group-hover:opacity-100")}
    </div>
  );
}

export function ListHeader() {
  return (
    <div className="flex items-center gap-3 border-b border-border px-2 py-2 font-mono text-[11px] text-muted sm:px-3">
      <span className="w-8 shrink-0" />
      <span className="flex-1">name</span>
      <span className="hidden w-20 shrink-0 text-right sm:block">size</span>
      <span className="hidden w-32 shrink-0 md:block">added by</span>
      <span className="hidden w-24 shrink-0 sm:block">date</span>
      <span className="w-7 shrink-0" />
    </div>
  );
}
