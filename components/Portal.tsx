"use client";

import { ArrowRight } from "lucide-react";
import { useNav } from "@/lib/nav";
import { firstName, useIdentity } from "@/lib/identity";
import { SPACES } from "@/components/shell/SpaceSwitcher";
import { NotificationBell } from "@/components/shell/NotificationBell";
import { AccountSwitcher } from "@/components/shell/AccountSwitcher";
import { Wordmark } from "@/components/ui/Logo";

/** Full-screen welcome portal shown on every fresh load, before a space is opened. */
export function Portal() {
  const { go } = useNav();
  const { me } = useIdentity();

  return (
    <div className="relative flex min-h-dvh flex-1 flex-col">
      <div className="flex h-14 shrink-0 items-center justify-end gap-1 px-4 sm:gap-1.5 sm:px-6">
        <NotificationBell />
        <AccountSwitcher />
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-6 pb-20 pt-4">
        <div className="flex w-full max-w-4xl flex-col items-center">
          <h1 className="group animate-fade-up flex items-end gap-2 text-foreground">
            <Wordmark className="h-14 sm:h-20" title="goodweird" />
            <span className="mb-[7px] font-mono text-[13px] font-medium leading-none text-muted sm:mb-[10px] sm:text-[15px]">
              hq
            </span>
          </h1>
          {me && (
            <p
              className="animate-fade-up mt-4 text-center text-[14px] text-muted-strong sm:mt-5"
              style={{ animationDelay: "40ms" }}
            >
              Hey {firstName(me.name)}. Where to?
            </p>
          )}

          <div className="mt-8 grid w-full grid-cols-1 gap-3 sm:mt-10 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
            {SPACES.map(({ id, label, subline, Icon }, i) => (
              <button
                key={id}
                type="button"
                onClick={() => go({ space: id })}
                style={{ animationDelay: `${80 + i * 60}ms` }}
                className="group animate-fade-up relative flex min-h-32 flex-col items-start justify-between gap-6 rounded-2xl border border-border bg-surface p-5 text-left card-shadow transition-[border-color,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-0 sm:min-h-44 sm:p-6"
              >
                <div className="flex w-full items-start justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent transition-[background-color,color,transform] duration-200 group-hover:-rotate-6 group-hover:bg-brand group-hover:text-white group-focus-visible:bg-brand group-focus-visible:text-white motion-reduce:group-hover:rotate-0">
                    <Icon size={20} />
                  </div>
                  <ArrowRight
                    size={16}
                    className="text-muted opacity-0 transition-all duration-200 -translate-x-1 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
                  />
                </div>
                <div>
                  <div className="font-heading text-[17px] font-bold tracking-tight text-foreground [font-stretch:110%] sm:text-[19px]">
                    {label}
                  </div>
                  <div className="mt-1 text-[13px] text-muted">{subline}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
