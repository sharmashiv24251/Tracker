export const STATUSES = ["todo", "in_progress", "done", "on_hold", "archived"] as const;
export type Status = (typeof STATUSES)[number];

/** The two task boards. A task without a `space` is a coding task. */
export type TaskSpace = "coding" | "content";

/** Where finished work is filed away; kept out of "All" views and new-task creation. */
export const ARCHIVED_STATUS = "archived" satisfies Status;

export const STATUS_CONFIG: Record<
  Status,
  { label: string; colorVar: string; bgVar: string }
> = {
  todo: { label: "To Do", colorVar: "var(--status-todo)", bgVar: "var(--status-todo-bg)" },
  in_progress: {
    label: "In Progress",
    colorVar: "var(--status-progress)",
    bgVar: "var(--status-progress-bg)",
  },
  done: { label: "Done", colorVar: "var(--status-done)", bgVar: "var(--status-done-bg)" },
  on_hold: {
    label: "On Hold",
    colorVar: "var(--status-hold)",
    bgVar: "var(--status-hold-bg)",
  },
  archived: {
    label: "Archive",
    colorVar: "var(--status-archived)",
    bgVar: "var(--status-archived-bg)",
  },
};

const CONTENT_STATUSES: readonly Status[] = ["todo", "in_progress", "done", "archived"];

const CONTENT_LABELS: Partial<Record<Status, string>> = {
  todo: "To do",
  in_progress: "Working",
};

/** The columns / options of a space, in board order. Content has no "On Hold". */
export function statusesFor(space: TaskSpace): readonly Status[] {
  return space === "content" ? CONTENT_STATUSES : STATUSES;
}

/** Human label of a status in a space (content calls `in_progress` "Working"). */
export function statusLabel(status: Status, space: TaskSpace = "coding"): string {
  if (space === "content") return CONTENT_LABELS[status] ?? STATUS_CONFIG[status].label;
  return STATUS_CONFIG[status].label;
}
