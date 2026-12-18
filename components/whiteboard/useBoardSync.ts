"use client";

import { useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { BOARD_HEIGHT, BOARD_WIDTH } from "@/lib/whiteboard";
import { BoardItem, ItemPatch, ServerItem } from "./types";

type CreateArgs = {
  kind: ServerItem["kind"];
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  text?: string;
  color?: string;
  fontSize?: number;
  storageId?: Id<"files">;
  points?: number[];
  strokeWidth?: number;
  authorId?: Id<"people">;
};

type ItemId = Id<"whiteboardItems">;

const TEMP_PREFIX = "tmp_";
export const isTempId = (id: string) => id.startsWith(TEMP_PREFIX);

function newTempId(): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  return TEMP_PREFIX + rand;
}

/** Items saved when the board was larger are shown (and next saved) inside the current sheet. */
function fitInsideBoard<T extends { x: number; y: number; w: number; h: number }>(item: T): T {
  const w = Math.min(item.w, BOARD_WIDTH);
  const h = Math.min(item.h, BOARD_HEIGHT);
  const x = Math.min(Math.max(0, item.x), BOARD_WIDTH - w);
  const y = Math.min(Math.max(0, item.y), BOARD_HEIGHT - h);
  if (x === item.x && y === item.y && w === item.w && h === item.h) return item;
  return { ...item, x, y, w, h };
}

/** Identifies a just-created item until its server id is known. */
function signature(i: { kind: string; x: number; y: number; z: number }): string {
  return `${i.kind}|${Math.round(i.x)}|${Math.round(i.y)}|${i.z}`;
}

/**
 * Handed from `create()` to its optimistic update, which runs synchronously inside the call.
 */
let nextOptimistic: {
  tempId: string;
  createdAt: number;
  url: string | null;
  authorName: string | null;
} | null = null;

/**
 * Live whiteboard items plus optimistic create / update / remove.
 * Every operation takes a client key (`ckey`); temp keys are resolved to server ids when known.
 */
export function useBoardSync(options: {
  authorName: string | null;
  onError: (err: unknown) => void;
}) {
  const { authorName, onError } = options;
  const server = useQuery(api.whiteboard.list);

  const createBase = useMutation(api.whiteboard.create);
  const updateBase = useMutation(api.whiteboard.update);
  const removeBase = useMutation(api.whiteboard.remove);

  const createMut = useMemo(
    () =>
      createBase.withOptimisticUpdate((store, args) => {
        const list = store.getQuery(api.whiteboard.list, {});
        const o = nextOptimistic;
        if (list === undefined || !o) return;
        const item: ServerItem = {
          ...args,
          _id: o.tempId as ItemId,
          _creationTime: o.createdAt,
          url: o.url,
          previewUrl: o.url,
          authorName: o.authorName,
        };
        store.setQuery(api.whiteboard.list, {}, [...list, item]);
      }),
    [createBase],
  );

  const updateMut = useMemo(
    () =>
      updateBase.withOptimisticUpdate((store, args) => {
        const list = store.getQuery(api.whiteboard.list, {});
        if (list === undefined) return;
        const { id, ...patch } = args;
        store.setQuery(
          api.whiteboard.list,
          {},
          list.map((i) => (i._id === id ? { ...i, ...patch } : i)),
        );
      }),
    [updateBase],
  );

  const removeMut = useMemo(
    () =>
      removeBase.withOptimisticUpdate((store, args) => {
        const list = store.getQuery(api.whiteboard.list, {});
        if (list === undefined) return;
        store.setQuery(
          api.whiteboard.list,
          {},
          list.filter((i) => i._id !== args.id),
        );
      }),
    [removeBase],
  );

  // Creations in flight (temp key + signature) and resolved temp keys for server ids.
  const [pending, setPending] = useState<{ tempId: string; sig: string }[]>([]);
  const [realToTemp, setRealToTemp] = useState<Record<string, string>>({});
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const resolvers = useRef(new Map<string, Promise<ItemId | null>>());

  const items: BoardItem[] | undefined = useMemo(() => {
    if (server === undefined) return undefined;
    const presentTemps = new Set(server.filter((i) => isTempId(i._id)).map((i) => i._id as string));
    const used = new Set<string>();
    const out: BoardItem[] = [];
    for (const item of server) {
      let ckey: string = item._id;
      if (!isTempId(item._id)) {
        const mapped = realToTemp[item._id];
        if (mapped) {
          ckey = mapped;
        } else {
          const sig = signature(item);
          const match = pending.find(
            (p) => !presentTemps.has(p.tempId) && !used.has(p.tempId) && p.sig === sig,
          );
          if (match) ckey = match.tempId;
        }
      }
      if (used.has(ckey)) ckey = item._id;
      used.add(ckey);
      if (hidden.has(ckey)) continue;
      out.push({ ...fitInsideBoard(item), ckey });
    }
    out.sort((a, b) => a.z - b.z || a._creationTime - b._creationTime);
    return out;
  }, [server, pending, realToTemp, hidden]);

  const itemsRef = useRef<BoardItem[]>([]);
  useEffect(() => {
    itemsRef.current = items ?? [];
  }, [items]);

  /** The server id for a client key if it is already known. */
  const knownId = useCallback((ckey: string): ItemId | null => {
    const item = itemsRef.current.find((i) => i.ckey === ckey);
    if (item && !isTempId(item._id)) return item._id;
    if (!isTempId(ckey)) return ckey as ItemId;
    return null;
  }, []);

  const resolveId = useCallback(
    async (ckey: string): Promise<ItemId | null> => {
      const id = knownId(ckey);
      if (id) return id;
      const p = resolvers.current.get(ckey);
      return p ? await p : null;
    },
    [knownId],
  );

  const create = useCallback(
    (args: CreateArgs, opts: { url?: string | null } = {}): string => {
      const tempId = newTempId();
      const sig = signature(args);
      setPending((p) => [...p, { tempId, sig }]);
      nextOptimistic = { tempId, createdAt: Date.now(), url: opts.url ?? null, authorName };
      let promise: Promise<ItemId | null>;
      try {
        promise = createMut(args)
          .then((id) => {
            setRealToTemp((m) => ({ ...m, [id]: tempId }));
            return id;
          })
          .catch((err: unknown) => {
            onError(err);
            return null;
          })
          .finally(() => {
            setPending((p) => p.filter((x) => x.tempId !== tempId));
          });
      } finally {
        nextOptimistic = null;
      }
      resolvers.current.set(tempId, promise);
      return tempId;
    },
    [createMut, authorName, onError],
  );

  /**
   * Commits a patch. `immediate` is true when the optimistic update has already been applied
   * (so a local override can be dropped right away); otherwise wait for `done`.
   */
  const update = useCallback(
    (ckey: string, patch: ItemPatch): { immediate: boolean; done: Promise<void> } => {
      const id = knownId(ckey);
      if (id) {
        const done = updateMut({ id, ...patch }).then(
          () => undefined,
          (err: unknown) => onError(err),
        );
        return { immediate: true, done };
      }
      const done = resolveId(ckey).then(async (real) => {
        if (!real) return;
        try {
          await updateMut({ id: real, ...patch });
        } catch (err) {
          onError(err);
        }
      });
      return { immediate: false, done };
    },
    [knownId, resolveId, updateMut, onError],
  );

  const remove = useCallback(
    (ckey: string) => {
      setHidden((prev) => {
        const next = new Set(prev);
        next.add(ckey);
        return next;
      });
      void resolveId(ckey).then(async (id) => {
        if (!id) return;
        try {
          await removeMut({ id });
        } catch (err) {
          onError(err);
        }
      });
    },
    [resolveId, removeMut, onError],
  );

  return { items, create, update, remove };
}
