"use client";

import { useNav } from "@/lib/nav";
import { SpaceSwitcher } from "./SpaceSwitcher";
import { NotificationBell } from "./NotificationBell";
import { AccountSwitcher } from "./AccountSwitcher";

/**
 * Sticky app bar shown inside every space: home, space switcher, bell, account.
 * Height is fixed (56px + 1px border) so sticky rows below it can offset against it.
 */
export function TopBar() {
  const { go } = useNav();

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-border bg-background/80 backdrop-blur-md">
      <div className="flex h-14 items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <h1 className="min-w-0 shrink">
          <button
            type="button"
            onClick={() => go({ space: null })}
            title="Back to Envo headquarters"
            className="block max-w-full truncate rounded-sm font-heading text-[15px] font-semibold tracking-tight text-foreground transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:text-[16px]"
          >
            Envo HQ
          </button>
        </h1>

        <div className="hidden h-5 w-px shrink-0 bg-border sm:block" />

        <SpaceSwitcher />

        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
          <NotificationBell />
          <AccountSwitcher />
        </div>
      </div>
    </header>
  );
}
