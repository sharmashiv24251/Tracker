import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";

const BATCH = 200;

/** Sets `space: "coding"` on tasks created before spaces existed. Re-schedules until done. */
export const backfillTaskSpace = internalMutation({
  args: {},
  handler: async (ctx) => {
    const tasks = await ctx.db
      .query("tasks")
      .withIndex("by_space", (q) => q.eq("space", undefined))
      .take(BATCH);
    for (const task of tasks) {
      await ctx.db.patch("tasks", task._id, { space: "coding" });
    }
    if (tasks.length === BATCH) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillTaskSpace, {});
    }
    return { updated: tasks.length, done: tasks.length < BATCH };
  },
});
