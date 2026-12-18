"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
} from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Doc, Id } from "@/convex/_generated/dataModel";

/**
 * Who is using the app. There is no real auth: the person is a trusted client-side choice,
 * remembered in localStorage so the "Who are you?" gate is only shown once per browser.
 */

const STORAGE_KEY = "tack:me";

/** Server / hydration snapshot: "we have not looked at localStorage yet". */
const NOT_READ = "\u0000not-read";

const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function readStored(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStored(id: string | null) {
  try {
    if (id) window.localStorage.setItem(STORAGE_KEY, id);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private mode / storage disabled: identity just won't persist across loads.
  }
  listeners.forEach((l) => l());
}

type IdentityValue = {
  /** People loaded and localStorage read. Until then render nothing identity-dependent. */
  ready: boolean;
  me: Doc<"people"> | null;
  people: Doc<"people">[];
  setMe: (id: Id<"people"> | null) => void;
};

const IdentityContext = createContext<IdentityValue | null>(null);

export function IdentityProvider({ children }: { children: ReactNode }) {
  const people = useQuery(api.people.list);
  const stored = useSyncExternalStore(subscribe, readStored, () => NOT_READ);

  const setMe = useCallback((id: Id<"people"> | null) => writeStored(id), []);

  const value = useMemo<IdentityValue>(() => {
    const list = people ?? [];
    const ready = people !== undefined && stored !== NOT_READ;
    // A stored id that no longer exists (person deleted) counts as unset.
    const me = ready && stored ? (list.find((p) => p._id === stored) ?? null) : null;
    return { ready, me, people: list, setMe };
  }, [people, stored, setMe]);

  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}

export function useIdentity(): IdentityValue {
  const ctx = useContext(IdentityContext);
  if (!ctx) throw new Error("useIdentity must be used inside <IdentityProvider>");
  return ctx;
}

/** The current person, for code rendered inside the identity gate. Throws if unset. */
export function useMe(): Doc<"people"> {
  const { me } = useIdentity();
  if (!me) throw new Error("useMe called outside the identity gate (no current person)");
  return me;
}

/** "Shivansh Sharma" → "Shivansh". */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}
