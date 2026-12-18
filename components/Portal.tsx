"use client";

import { ArrowRight } from "lucide-react";
import { Folder, FOLDERS } from "./FolderSwitcher";

const SUBLINES: Record<Folder, string> = {
  coding: "Tasks & board",
  content: "Coming soon",
};

/** Full-screen welcome portal shown on every fresh load, before a folder is opened. */
export function Portal({ onSelect }: { onSelect: (folder: Folder) => void }) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col items-center justify-center px-6 py-16">
      <div className="flex w-full max-w-xl flex-col items-center">
        <h1 className="animate-fade-up text-center font-heading text-[22px] font-semibold tracking-tight text-foreground sm:text-[28px]">
          Welcome to Envo headquarters.
        </h1>

        <div className="mt-8 grid w-full grid-cols-1 gap-3 sm:mt-10 sm:grid-cols-2 sm:gap-4">
          {FOLDERS.map(({ id, label, Icon }, i) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              style={{ animationDelay: `${80 + i * 60}ms` }}
              className="group animate-fade-up relative flex min-h-36 flex-col items-start justify-between gap-6 rounded-2xl border border-border bg-surface p-5 text-left card-shadow transition-[border-color,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-0 sm:min-h-44 sm:p-6"
            >
              <div className="flex w-full items-start justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Icon size={20} />
                </div>
                <ArrowRight
                  size={16}
                  className="text-muted opacity-0 transition-all duration-200 -translate-x-1 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
                />
              </div>
              <div>
                <div className="font-heading text-[16px] font-semibold tracking-tight text-foreground sm:text-[17px]">
                  {label}
                </div>
                <div className="mt-1 text-[13px] text-muted">{SUBLINES[id]}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
