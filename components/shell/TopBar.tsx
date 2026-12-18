"use client";

import { useNav } from "@/lib/nav";
import { Wordmark } from "@/components/ui/Logo";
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
            title="Back to goodweird hq"
            aria-label="Back to goodweird hq"
            className="group flex items-end gap-1.5 rounded-sm text-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Wordmark className="h-7 sm:h-8" title="goodweird" />
            <span
              aria-hidden
              className="mb-[4px] hidden font-mono text-[11px] font-medium leading-none text-muted transition-colors group-hover:text-foreground min-[400px]:inline"
            >
              hq
            </span>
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
