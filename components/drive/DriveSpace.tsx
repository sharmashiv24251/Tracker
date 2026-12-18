"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowDownUp,
  Check,
  ChevronRight,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List,
  Loader2,
  Search,
  Upload,
  UploadCloud,
  X,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { useNav } from "@/lib/nav";
import { useMe } from "@/lib/identity";
import { useDownloadFile } from "@/lib/upload";
import { errorText, useDriveUploadActions } from "@/lib/driveUploads";
import { readDrop } from "@/lib/dropEntries";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dropdown } from "@/components/ui/Dropdown";
import { Popover } from "@/components/shell/Popover";
import { ImageLightbox, LightboxImage } from "@/components/ImageLightbox";
import { useNow } from "@/components/content/references/time";
import { GridTile, ItemHandlers, ListHeader, ListRow } from "./DriveItems";
import { ItemMenu, MenuAction, MenuState } from "./ItemMenu";
import { MoveDialog } from "./MoveDialog";
import {
  Crumb,
  DRAG_TYPE,
  DragPayload,
  DriveItem,
  DriveListing,
  SortKey,
  ViewMode,
  isEditableTarget,
  itemKey,
  itemName,
  mediaKind,
  otherLayerOpen,
  readDragPayload,
  sortFiles,
  sortFolders,
} from "./shared";

type FolderId = Id<"driveFolders">;

// ---------------------------------------------------------------- persisted preferences

const VIEW_KEY = "tack:drive:view";
const SORT_KEY = "tack:drive:sort";

function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = window.localStorage.getItem(key);
    return v && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

function writePref(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage disabled: the choice just isn't remembered.
  }
}

const SORTS: { value: SortKey; label: string }[] = [
  { value: "name", label: "Name" },
  { value: "newest", label: "Newest" },
  { value: "size", label: "Size" },
];

function useDebounced<T>(value: T, ms: number): T {
  const [out, setOut] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setOut(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return out;
}

function hasOsFiles(types: readonly string[]): boolean {
  return types.includes("Files") && !types.includes(DRAG_TYPE);
}

// ---------------------------------------------------------------- space

/** Drive: a shared folder tree for any kind of file. */
export function DriveSpace() {
  const { driveFolderId, go } = useNav();
  const me = useMe();
  const now = useNow();
  const uploads = useDriveUploadActions();
  const downloadFile = useDownloadFile();

  const data = useQuery(api.drive.list, driveFolderId ? { folderId: driveFolderId } : {});
  // While the next folder loads, keep showing the last listing (dimmed) instead of a blank.
  const [shown, setShown] = useState<DriveListing | null | undefined>(data);
  if (data !== undefined && data !== shown) setShown(data);
  const listing = data ?? shown ?? undefined;
  const switching = data === undefined && shown !== undefined;

  // The open folder was deleted (here or by someone else): fall back to the root.
  useEffect(() => {
    if (data === null) go({ driveFolderId: null });
  }, [data, go]);

  const [view, setViewState] = useState<ViewMode>(() => readPref(VIEW_KEY, ["grid", "list"], "grid"));
  const [sort, setSortState] = useState<SortKey>(() =>
    readPref(SORT_KEY, ["name", "newest", "size"], "name"),
  );
  const setView = (v: ViewMode) => {
    setViewState(v);
    writePref(VIEW_KEY, v);
  };
  const setSort = (s: SortKey) => {
    setSortState(s);
    writePref(SORT_KEY, s);
  };

  const [searchText, setSearchText] = useState("");
  const searchQuery = useDebounced(searchText.trim(), 200);
  const searching = searchText.trim().length > 0;
  const results = useQuery(api.drive.search, searchQuery ? { query: searchQuery } : "skip");

  const createFolder = useMutation(api.drive.createFolder);
  const renameFolder = useMutation(api.drive.renameFolder);
  const renameFile = useMutation(api.drive.renameFile);
  const moveFolder = useMutation(api.drive.moveFolder);
  const moveFile = useMutation(api.drive.moveFile);
  const removeFolder = useMutation(api.drive.removeFolder);
  const removeFile = useMutation(api.drive.removeFile);

  const [menu, setMenu] = useState<MenuState | null>(null);
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [moving, setMoving] = useState<DriveItem | null>(null);
  const [deleting, setDeleting] = useState<DriveItem | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [notice]);

  const fail = useCallback((err: unknown) => setNotice(errorText(err)), []);

  const currentFolder = listing?.folder ?? null;
  // Uploads go to the folder in the nav state, even while its listing is still loading.
  const destination = useMemo(
    () => ({
      folderId: driveFolderId,
      folderName:
        driveFolderId === null
          ? "Drive"
          : currentFolder?._id === driveFolderId
            ? currentFolder.name
            : "this folder",
    }),
    [driveFolderId, currentFolder],
  );

  // ------------------------------------------------------------ items

  const items: DriveItem[] = useMemo(() => {
    if (searching) {
      if (!results) return [];
      return [
        ...results.folders.map((f) => ({ kind: "folder" as const, folder: f, path: f.path })),
        ...sortFiles(results.files, sort).map((f) => ({ kind: "file" as const, file: f, path: f.path })),
      ];
    }
    if (!listing) return [];
    return [
      ...sortFolders(listing.folders, sort).map((f) => ({ kind: "folder" as const, folder: f })),
      ...sortFiles(listing.files, sort).map((f) => ({ kind: "file" as const, file: f })),
    ];
  }, [searching, results, listing, sort]);

  const folderItems = items.filter((i) => i.kind === "folder");
  const fileItems = items.filter((i) => i.kind === "file");

  // Images and videos in view form the lightbox gallery.
  const gallery = useMemo(() => {
    const out: (LightboxImage & { key: string })[] = [];
    for (const item of items) {
      if (item.kind !== "file" || !item.file.file.url) continue;
      const kind = mediaKind(item.file.file.contentType, item.file.name);
      if (kind !== "image" && kind !== "video") continue;
      out.push({
        key: item.file._id,
        id: item.file._id,
        url: item.file.file.url,
        fileId: item.file.file.id,
        kind,
      });
    }
    return out;
  }, [items]);

  // ------------------------------------------------------------ actions

  const openFolder = useCallback(
    (id: FolderId | null) => {
      setSearchText("");
      setRenamingKey(null);
      go({ driveFolderId: id });
    },
    [go],
  );

  const openItem = (item: DriveItem) => {
    if (item.kind === "folder") {
      openFolder(item.folder._id);
      return;
    }
    const f = item.file;
    const index = gallery.findIndex((g) => g.key === f._id);
    if (index >= 0) {
      setLightboxIndex(index);
      return;
    }
    if (f.file.url) window.open(f.file.url, "_blank", "noopener,noreferrer");
    else setNotice("This file is no longer available");
  };

  const download = async (item: DriveItem) => {
    if (item.kind !== "file") return;
    try {
      await downloadFile(item.file.file.id);
    } catch (err) {
      fail(err);
    }
  };

  const moveTo = useCallback(
    async (payload: DragPayload, target: FolderId | null) => {
      if (payload.kind === "folder") {
        if (payload.id === target) return;
        await moveFolder({ id: payload.id, parentId: target ?? undefined });
      } else {
        await moveFile({ id: payload.id, folderId: target ?? undefined });
      }
    },
    [moveFolder, moveFile],
  );

  const dropOnto = useCallback(
    (payload: DragPayload, target: FolderId | null) => {
      moveTo(payload, target).catch(fail);
    },
    [moveTo, fail],
  );

  const rename = async (item: DriveItem, name: string | null) => {
    setRenamingKey(null);
    if (name === null) return;
    try {
      if (item.kind === "folder") await renameFolder({ id: item.folder._id, name });
      else await renameFile({ id: item.file._id, name });
    } catch (err) {
      fail(err);
    }
  };

  const confirmDelete = async (item: DriveItem) => {
    try {
      if (item.kind === "folder") await removeFolder({ id: item.folder._id });
      else await removeFile({ id: item.file._id });
    } catch (err) {
      fail(err);
    }
  };

  const onMenuAction = (item: DriveItem, action: MenuAction) => {
    if (action === "open") openItem(item);
    else if (action === "download") void download(item);
    else if (action === "rename") setRenamingKey(itemKey(item));
    else if (action === "move") setMoving(item);
    else if (action === "delete") setDeleting(item);
  };

  const startUpload = useCallback(
    (files: File[]) => {
      if (files.length > 0) uploads.upload(files.map((file) => ({ file, dirs: [] })), destination);
    },
    [uploads, destination],
  );

  // ------------------------------------------------------------ paste & drop

  const blocked =
    newFolderOpen ||
    moving !== null ||
    deleting !== null ||
    (lightboxIndex !== null && lightboxIndex < gallery.length);

  useEffect(() => {
    if (blocked) return;
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;
      if (otherLayerOpen()) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length === 0) return;
      e.preventDefault();
      startUpload(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [blocked, startUpload]);

  const onDragEnter = (e: React.DragEvent) => {
    if (blocked || !hasOsFiles(e.dataTransfer.types)) return;
    e.preventDefault();
    dragDepth.current += 1;
    if (!dragging) setDragging(true);
  };
  const onDragOver = (e: React.DragEvent) => {
    if (blocked || !hasOsFiles(e.dataTransfer.types)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (blocked || !hasOsFiles(e.dataTransfer.types)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };
  const onDrop = (e: React.DragEvent) => {
    dragDepth.current = 0;
    setDragging(false);
    if (blocked || !hasOsFiles(e.dataTransfer.types)) return;
    e.preventDefault();
    const dest = destination;
    readDrop(e.dataTransfer)
      .then(({ files, dirs }) => {
        if (dirs.length > 0) return uploads.uploadTree(files, dirs, dest);
        if (files.length > 0) uploads.upload(files, dest);
      })
      .catch(fail);
  };

  // ------------------------------------------------------------ render

  const handlersFor = (item: DriveItem): ItemHandlers => ({
    onOpen: () => openItem(item),
    onMenu: (x, y) =>
      setMenu({ key: itemKey(item), x, y, isFolder: item.kind === "folder" }),
    onRenameStart: () => setRenamingKey(itemKey(item)),
    onRenameDone: (name) => void rename(item, name),
    onDropItem: (payload) =>
      item.kind === "folder" ? dropOnto(payload, item.folder._id) : undefined,
    onOpenLocation: searching ? (id) => openFolder(id) : undefined,
  });

  const menuItem = menu ? items.find((i) => itemKey(i) === menu.key) : undefined;
  const loading = searching ? results === undefined && searchQuery !== "" : listing === undefined;
  const dense = fileItems.length > 24;
  const breadcrumbs = listing?.breadcrumbs ?? [];

  return (
    <div
      className="relative flex flex-1 flex-col md:min-h-0"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {/* Header */}
      <div className="flex shrink-0 flex-col gap-2.5 px-4 pb-3 pt-3 sm:px-6 md:flex-row md:items-center md:gap-3 md:pt-4">
        <Breadcrumbs
          crumbs={breadcrumbs}
          searching={searching}
          onOpen={openFolder}
          onDropItem={dropOnto}
        />
        <div className="flex items-center gap-1.5 sm:gap-2 md:ml-auto">
          <label className="relative flex h-8 min-w-0 flex-1 items-center md:w-56 md:flex-none">
            <Search size={14} className="pointer-events-none absolute left-2.5 text-muted" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setSearchText("");
              }}
              placeholder="Search Drive"
              aria-label="Search Drive"
              className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-7 text-[13px] text-foreground placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 [&::-webkit-search-cancel-button]:hidden"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText("")}
                className="absolute right-1.5 rounded p-0.5 text-muted hover:text-foreground"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </label>

          <Dropdown
            value={sort}
            onChange={setSort}
            options={SORTS}
            align="right"
            renderTrigger={(opt) => (
              <span
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2 text-[13px] text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground sm:px-2.5"
                title="Sort"
              >
                <ArrowDownUp size={14} />
                <span className="hidden sm:inline">{opt?.label}</span>
              </span>
            )}
            renderOption={(opt, active) => (
              <span className="flex w-full items-center justify-between gap-3">
                {opt.label}
                {active && <Check size={14} className="text-accent" />}
              </span>
            )}
          />

          <div className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5">
            {(
              [
                ["grid", LayoutGrid, "Grid view"],
                ["list", List, "List view"],
              ] as const
            ).map(([mode, Icon, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setView(mode)}
                aria-pressed={view === mode}
                aria-label={label}
                title={label}
                className={`flex h-6 w-7 items-center justify-center rounded-md transition-colors ${
                  view === mode
                    ? "bg-accent-soft text-accent"
                    : "text-muted hover:bg-surface-hover hover:text-foreground"
                }`}
              >
                <Icon size={14} />
              </button>
            ))}
          </div>

          <Button
            size="sm"
            onClick={() => setNewFolderOpen(true)}
            className="shrink-0 px-2 sm:px-3"
            aria-label="New folder"
            title="New folder"
          >
            <FolderPlus size={14} />
            <span className="hidden sm:inline">New folder</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => fileInput.current?.click()}
            className="shrink-0 px-2.5 sm:px-3"
            aria-label="Upload files"
          >
            <Upload size={14} />
            <span className="hidden sm:inline">Upload</span>
          </Button>
          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              startUpload(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {/* Listing */}
      <div className="flex flex-1 flex-col px-4 pb-24 sm:px-6 md:min-h-0 md:overflow-y-auto">
        {searching && (
          <div className="pb-3 text-[13px] text-muted">
            {loading ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 size={13} className="animate-spin" /> Searching…
              </span>
            ) : (
              <>
                <span className="font-mono font-medium tabular-nums text-foreground">{items.length}</span>{" "}
                {items.length === 1 ? "result" : "results"} for “{searchText.trim()}” across Drive
              </>
            )}
          </div>
        )}

        {loading && !searching ? (
          <Skeleton view={view} />
        ) : items.length === 0 && !loading ? (
          searching ? (
            <EmptySearch query={searchText.trim()} />
          ) : (
            <EmptyFolder
              root={currentFolder === null}
              onUpload={() => fileInput.current?.click()}
              onNewFolder={() => setNewFolderOpen(true)}
            />
          )
        ) : (
          <div className={`transition-opacity ${switching ? "opacity-50" : ""}`}>
            {view === "grid" ? (
              <div className="flex flex-col gap-5">
                {folderItems.length > 0 && (
                  <section>
                    <SectionLabel>Folders</SectionLabel>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] sm:gap-2.5">
                      {folderItems.map((item) => (
                        <GridTile
                          key={itemKey(item)}
                          item={item}
                          now={now}
                          renaming={renamingKey === itemKey(item)}
                          {...handlersFor(item)}
                        />
                      ))}
                    </div>
                  </section>
                )}
                {fileItems.length > 0 && (
                  <section>
                    <SectionLabel>Files</SectionLabel>
                    <div
                      className={`grid gap-2 sm:gap-2.5 ${
                        dense
                          ? "grid-cols-[repeat(auto-fill,minmax(130px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]"
                          : "grid-cols-[repeat(auto-fill,minmax(150px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(180px,1fr))]"
                      }`}
                    >
                      {fileItems.map((item) => (
                        <GridTile
                          key={itemKey(item)}
                          item={item}
                          now={now}
                          renaming={renamingKey === itemKey(item)}
                          {...handlersFor(item)}
                        />
                      ))}
                    </div>
                  </section>
                )}
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-border bg-surface">
                <ListHeader />
                {items.map((item) => (
                  <ListRow
                    key={itemKey(item)}
                    item={item}
                    now={now}
                    renaming={renamingKey === itemKey(item)}
                    {...handlersFor(item)}
                  />
                ))}
              </div>
            )}
            {!searching && listing?.truncated && (
              <p className="pt-4 text-center text-[12px] text-muted">
                Showing the first 500 folders and 500 files. Use search or subfolders to find the
                rest.
              </p>
            )}
          </div>
        )}
      </div>

      {dragging && (
        <div className="animate-overlay-in pointer-events-none absolute inset-2 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-accent-soft/85 shadow-[inset_0_0_60px_-10px_var(--color-accent)] backdrop-blur-[2px] sm:inset-3">
          <div className="flex flex-col items-center gap-2.5 px-6 text-center">
            <UploadCloud size={34} className="animate-bounce text-accent" />
            <div className="font-heading text-[20px] font-bold tracking-tight text-foreground [font-stretch:110%]">
              Let go. It goes in {destination.folderName}.
            </div>
            <div className="font-mono text-[11px] text-muted-strong">
              up to 5 GB a file · folders keep their shape
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="animate-fade-up fixed bottom-4 left-1/2 z-[90] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-lg bg-foreground px-3.5 py-2 text-[13px] text-background shadow-lg"
        >
          {notice}
        </div>
      )}

      {menu && menuItem && (
        <ItemMenu
          menu={menu}
          onAction={(action) => onMenuAction(menuItem, action)}
          onClose={closeMenu}
        />
      )}

      {newFolderOpen && (
        <NewFolderDialog
          parentName={destination.folderName}
          onClose={() => setNewFolderOpen(false)}
          onCreate={async (name) => {
            await createFolder({
              name,
              parentId: destination.folderId ?? undefined,
              createdById: me._id,
            });
          }}
        />
      )}

      {moving && (
        <MoveDialog
          name={itemName(moving)}
          movingFolderId={moving.kind === "folder" ? moving.folder._id : null}
          currentParentId={
            moving.kind === "file"
              ? moving.file.folderId
              : ((moving.path ? moving.path.at(-1)?._id : currentFolder?._id) ?? null)
          }
          onMove={(target) =>
            moveTo(
              moving.kind === "folder"
                ? { kind: "folder", id: moving.folder._id }
                : { kind: "file", id: moving.file._id },
              target,
            )
          }
          onClose={() => setMoving(null)}
        />
      )}

      {deleting && (
        <DeleteConfirm
          item={deleting}
          onClose={() => setDeleting(null)}
          onConfirm={() => void confirmDelete(deleting)}
        />
      )}

      <ImageLightbox
        images={gallery}
        index={lightboxIndex}
        onIndexChange={setLightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  );
}

// ---------------------------------------------------------------- breadcrumbs

function Breadcrumbs({
  crumbs,
  searching,
  onOpen,
  onDropItem,
}: {
  crumbs: Crumb[];
  searching: boolean;
  onOpen: (id: FolderId | null) => void;
  onDropItem: (payload: DragPayload, target: FolderId | null) => void;
}) {
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  // Long paths: Drive › … › parent › current.
  const collapse = crumbs.length > 3;
  const hidden = collapse ? crumbs.slice(0, crumbs.length - 2) : [];
  const visible = collapse ? crumbs.slice(-2) : crumbs;

  return (
    <nav aria-label="Folder path" className="flex min-w-0 items-center gap-0.5">
      <CrumbButton
        label="Drive"
        icon
        current={crumbs.length === 0 && !searching}
        onClick={() => onOpen(null)}
        onDropItem={(p) => onDropItem(p, null)}
      />
      {collapse && (
        <>
          <ChevronRight size={14} className="shrink-0 text-muted" />
          <button
            ref={moreRef}
            type="button"
            onClick={() => setHiddenOpen((o) => !o)}
            className="shrink-0 rounded-md px-1.5 py-1 text-[14px] text-muted-strong hover:bg-surface-hover hover:text-foreground"
            aria-label="Show hidden folders in path"
          >
            …
          </button>
          <Popover
            open={hiddenOpen}
            onClose={() => setHiddenOpen(false)}
            anchorRef={moreRef}
            align="left"
            className="min-w-[180px]"
          >
            {hidden.map((c) => (
              <button
                key={c._id}
                type="button"
                onClick={() => {
                  setHiddenOpen(false);
                  onOpen(c._id);
                }}
                className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-[13px] text-foreground hover:bg-surface-hover"
              >
                <span className="truncate">{c.name}</span>
              </button>
            ))}
          </Popover>
        </>
      )}
      {visible.map((c, i) => (
        <span key={c._id} className="flex min-w-0 items-center gap-0.5">
          <ChevronRight size={14} className="shrink-0 text-muted" />
          <CrumbButton
            label={c.name}
            current={i === visible.length - 1 && !searching}
            onClick={() => onOpen(c._id)}
            onDropItem={(p) => onDropItem(p, c._id)}
          />
        </span>
      ))}
    </nav>
  );
}

function CrumbButton({
  label,
  icon,
  current,
  onClick,
  onDropItem,
}: {
  label: string;
  icon?: boolean;
  current: boolean;
  onClick: () => void;
  onDropItem: (payload: DragPayload) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={current ? "page" : undefined}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        const payload = readDragPayload(e.dataTransfer);
        if (payload) onDropItem(payload);
      }}
      title={label}
      className={`flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 font-heading text-[16px] tracking-tight transition-colors sm:text-[18px] ${
        over
          ? "bg-accent-soft text-accent ring-2 ring-accent/40"
          : current
            ? "font-bold text-foreground [font-stretch:110%]"
            : "text-muted-strong hover:bg-surface-hover hover:text-foreground"
      }`}
    >
      {icon && <HardDrive size={16} className="shrink-0" />}
      <span className="max-w-[40vw] truncate sm:max-w-[16rem]">{label}</span>
    </button>
  );
}

// ---------------------------------------------------------------- dialogs

function NewFolderDialog({
  parentName,
  onCreate,
  onClose,
}: {
  parentName: string;
  onCreate: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState("Untitled folder");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.select();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onCreate(name.trim());
      onClose();
    } catch (err) {
      setError(errorText(err, "Couldn't create the folder"));
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="New folder" maxWidthClassName="max-w-sm" z={60}>
      <form onSubmit={(e) => void submit(e)} className="p-5">
        <label className="block text-[12px] text-muted">
          In <span className="font-medium text-muted-strong">{parentName}</span>
        </label>
        <input
          ref={inputRef}
          autoFocus
          value={name}
          maxLength={255}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          className="mt-1.5 h-9 w-full rounded-lg border border-border bg-surface px-3 text-[13px] text-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
          aria-label="Folder name"
        />
        {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={!name.trim() || busy}>
            {busy && <Loader2 size={14} className="animate-spin" />}
            Create
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteConfirm({
  item,
  onClose,
  onConfirm,
}: {
  item: DriveItem;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const stats = useQuery(
    api.drive.folderStats,
    item.kind === "folder" ? { id: item.folder._id } : "skip",
  );
  const name = itemName(item);
  let description: string;
  if (item.kind === "file") {
    description = `“${name}” will be deleted for everyone. This can't be undone.`;
  } else if (!stats) {
    description = `“${name}” and everything inside it will be deleted for everyone. This can't be undone.`;
  } else {
    const parts: string[] = [];
    if (stats.files > 0) parts.push(`${stats.files}${stats.truncated ? "+" : ""} ${stats.files === 1 ? "file" : "files"}`);
    if (stats.folders > 0) parts.push(`${stats.folders} ${stats.folders === 1 ? "subfolder" : "subfolders"}`);
    description =
      parts.length === 0
        ? `The empty folder “${name}” will be deleted.`
        : `“${name}” and the ${parts.join(" and ")} inside it will be deleted for everyone. This can't be undone.`;
  }
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={onConfirm}
      title={item.kind === "folder" ? "Delete folder?" : "Delete file?"}
      description={description}
    />
  );
}

// ---------------------------------------------------------------- states

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="pb-2 font-heading text-[13px] font-semibold tracking-tight text-muted-strong">{children}</h2>
  );
}

function Skeleton({ view }: { view: ViewMode }) {
  if (view === "list") {
    return (
      <div className="overflow-hidden rounded-xl border border-border bg-surface" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 border-b border-border px-3 py-2.5 last:border-b-0">
            <div className="size-8 animate-pulse rounded-md bg-surface-hover" />
            <div className="h-3 flex-1 animate-pulse rounded bg-surface-hover" style={{ maxWidth: `${60 - i * 5}%` }} />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Loading Drive">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] sm:gap-2.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[54px] animate-pulse rounded-xl border border-border bg-surface" />
        ))}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(180px,1fr))] sm:gap-2.5">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="overflow-hidden rounded-xl border border-border bg-surface" style={{ opacity: 1 - i * 0.08 }}>
            <div className="aspect-[4/3] animate-pulse bg-surface-hover" />
            <div className="space-y-1.5 p-2">
              <div className="h-3 w-3/4 animate-pulse rounded bg-surface-hover" />
              <div className="h-2.5 w-1/2 animate-pulse rounded bg-surface-hover" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyFolder({
  root,
  onUpload,
  onNewFolder,
}: {
  root: boolean;
  onUpload: () => void;
  onNewFolder: () => void;
}) {
  return (
    <div className="flex flex-1 items-start justify-center pt-2 md:items-center md:pt-0">
      <div className="group flex w-full max-w-xl flex-col items-center gap-4 rounded-2xl border-2 border-dashed border-border-strong px-6 py-12 transition-colors hover:border-accent/50 text-center sm:py-16">
        <div className="flex size-12 -rotate-6 items-center justify-center rounded-2xl bg-accent-soft text-accent transition-transform duration-300 group-hover:rotate-0">
          {root ? <HardDrive size={22} /> : <UploadCloud size={22} />}
        </div>
        <div className="space-y-1.5">
          <div className="font-heading text-[20px] font-bold tracking-tight text-foreground [font-stretch:110%]">
            {root ? "Nothing in the Drive yet" : "Empty. Suspiciously tidy."}
          </div>
          <p className="mx-auto max-w-sm text-[13px] leading-relaxed text-muted">
            {root
              ? "The shared drawer for everything you pass around. Drop files or whole folders here, paste, or upload. Any type, up to 5 GB each."
              : "Drop files or folders here, paste, or upload."}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="primary" size="sm" onClick={onUpload}>
            <Upload size={14} />
            Upload files
          </Button>
          <Button size="sm" onClick={onNewFolder}>
            <FolderPlus size={14} />
            New folder
          </Button>
        </div>
      </div>
    </div>
  );
}

function EmptySearch({ query }: { query: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-16 text-center">
      <Search size={22} className="text-muted" />
      <div className="font-heading text-[16px] font-semibold tracking-tight text-foreground">Nothing called “{query}”</div>
      <p className="max-w-xs text-[13px] text-muted">
        Search only reads folder and file names, across the whole Drive. Try the start of a word.
      </p>
    </div>
  );
}
