import { PenLine } from "lucide-react";

export function ContentComingSoon() {
  return (
    <div className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="flex max-w-sm flex-col items-center text-center animate-fade-up">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <PenLine size={20} />
        </div>
        <h2 className="font-heading text-[16px] font-semibold tracking-tight text-foreground">
          Content
        </h2>
        <p className="mt-1.5 text-[13px] text-muted">Coming soon</p>
      </div>
    </div>
  );
}
