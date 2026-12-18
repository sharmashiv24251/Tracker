"use client";

import { useCallback, useRef, useState } from "react";
import { Check, ChevronDown, Users } from "lucide-react";
import { firstName, useIdentity } from "@/lib/identity";
import { Avatar } from "@/components/ui/Avatar";
import { PeopleModal } from "@/components/PeopleModal";
import { Popover } from "./Popover";

/** Always-visible "who am I" control: avatar + first name, menu to view as someone else. */
export function AccountSwitcher() {
  const { me, people, setMe } = useIdentity();
  const [open, setOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  if (!me) return null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Viewing as ${me.name}`}
        className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg pl-1 pr-1.5 text-[13px] font-medium transition-colors sm:pr-2 ${
          open
            ? "bg-surface-hover text-foreground"
            : "text-muted-strong hover:bg-surface-hover hover:text-foreground"
        }`}
      >
        <Avatar name={me.name} size="sm" className="ring-0" />
        <span className="hidden max-w-[120px] truncate text-foreground sm:inline">
          {firstName(me.name)}
        </span>
        <ChevronDown
          size={13}
          className={`text-muted transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      <Popover open={open} onClose={close} anchorRef={triggerRef} className="w-56">
        <div role="menu" aria-label="Viewing as">
          <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
            Viewing as
          </div>
          {people.map((person) => {
            const active = person._id === me._id;
            return (
              <button
                key={person._id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setMe(person._id);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-surface-hover"
              >
                <Avatar name={person.name} size="xs" className="ring-0" />
                <span
                  className={`min-w-0 flex-1 truncate ${active ? "font-medium text-foreground" : "text-muted-strong"}`}
                >
                  View as {firstName(person.name)}
                </span>
                {active && <Check size={14} className="shrink-0 text-accent" />}
              </button>
            );
          })}
          <div className="mx-1 my-1 h-px bg-border" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setPeopleOpen(true);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <Users size={14} className="shrink-0" />
            Manage people
          </button>
        </div>
      </Popover>

      <PeopleModal open={peopleOpen} onClose={() => setPeopleOpen(false)} />
    </>
  );
}
