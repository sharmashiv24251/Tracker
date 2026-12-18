"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { ArrowRight, Plus } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { firstName, useIdentity } from "@/lib/identity";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";

/** Full-screen first-visit gate: pick who you are. Remembered in localStorage. */
export function WhoAreYou() {
  const { people, setMe } = useIdentity();
  const createPerson = useMutation(api.people.create);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);

  const addSelf = async () => {
    const name = newName.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const id = await createPerson({ name });
      setMe(id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-1 flex-col items-center justify-center px-6 py-16">
      <div className="flex w-full max-w-xl flex-col items-center">
        <h1 className="animate-fade-up text-center font-heading text-[22px] font-semibold tracking-tight text-foreground sm:text-[28px]">
          Who are you?
        </h1>
        <p
          className="animate-fade-up mt-2 text-center text-[13px] text-muted"
          style={{ animationDelay: "40ms" }}
        >
          We&apos;ll remember this on this device. You can switch any time.
        </p>

        {people.length > 0 ? (
          <div className="mt-8 grid w-full grid-cols-3 gap-2.5 sm:mt-10 sm:gap-4">
            {people.map((person, i) => (
              <button
                key={person._id}
                type="button"
                onClick={() => setMe(person._id)}
                style={{ animationDelay: `${80 + i * 50}ms` }}
                className="group animate-fade-up relative flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface px-2 py-6 text-center card-shadow transition-[border-color,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-0 sm:py-7"
              >
                <Avatar name={person.name} size="lg" className="ring-4" />
                <span className="flex items-center gap-1 font-heading text-[15px] font-semibold tracking-tight text-foreground sm:text-[16px]">
                  {firstName(person.name)}
                </span>
                <ArrowRight
                  size={14}
                  className="absolute right-3 top-3 text-muted opacity-0 transition-all duration-200 -translate-x-1 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
                />
              </button>
            ))}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addSelf();
            }}
            className="animate-fade-up mt-8 flex w-full max-w-sm items-center gap-2 rounded-xl border border-border bg-surface p-1.5 pl-3 card-shadow"
          >
            <Plus size={14} className="shrink-0 text-muted" />
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Your name…"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted"
            />
            <Button type="submit" size="sm" variant="primary" disabled={!newName.trim() || busy}>
              Continue
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
