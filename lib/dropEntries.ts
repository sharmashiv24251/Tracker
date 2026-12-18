/**
 * Reads files dropped from the OS, including whole folders (via `webkitGetAsEntry`), keeping
 * each file's folder path so the structure can be recreated. Browsers without entry support
 * fall back to the flat file list.
 */

export type DroppedFile = { file: File; /** Folder names from the drop root down. */ dirs: string[] };
export type DropContents = { files: DroppedFile[]; /** Every folder path, empty ones too. */ dirs: string[][] };

const JUNK = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);

function readFile(entry: FileSystemFileEntry): Promise<File | null> {
  return new Promise((resolve) => entry.file(resolve, () => resolve(null)));
}

function readBatch(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve) => reader.readEntries(resolve, () => resolve([])));
}

async function walk(entry: FileSystemEntry, dirs: string[], out: DropContents): Promise<void> {
  if (entry.isFile) {
    if (JUNK.has(entry.name)) return;
    const file = await readFile(entry as FileSystemFileEntry);
    if (file) out.files.push({ file, dirs });
    return;
  }
  if (!entry.isDirectory) return;
  const path = [...dirs, entry.name];
  out.dirs.push(path);
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  // readEntries returns at most ~100 entries per call: keep reading until it returns none.
  for (;;) {
    const batch = await readBatch(reader);
    if (batch.length === 0) break;
    for (const child of batch) await walk(child, path, out);
  }
}

/**
 * Must be called synchronously inside the drop handler (the DataTransfer is emptied once the
 * event returns); the returned promise resolves after the folders have been read.
 */
export function readDrop(data: DataTransfer): Promise<DropContents> {
  const flat = Array.from(data.files ?? []);
  const entries: FileSystemEntry[] = [];
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== "file") continue;
    const entry = typeof item.webkitGetAsEntry === "function" ? item.webkitGetAsEntry() : null;
    if (entry) entries.push(entry);
  }

  if (!entries.some((e) => e.isDirectory)) {
    // Plain files (or no entry support). A folder seen as a "file" has no type and no bytes.
    const files = flat
      .filter((f) => !(entries.length === 0 && f.size === 0 && f.type === ""))
      .map((file) => ({ file, dirs: [] }));
    return Promise.resolve({ files, dirs: [] });
  }

  return (async () => {
    const out: DropContents = { files: [], dirs: [] };
    for (const entry of entries) {
      try {
        await walk(entry, [], out);
      } catch {
        // An unreadable entry is skipped; the rest still uploads.
      }
    }
    return out;
  })();
}

/** Files from a paste / file input, flat. */
export function filesOf(list: FileList | null | undefined): DroppedFile[] {
  return Array.from(list ?? []).map((file) => ({ file, dirs: [] }));
}
