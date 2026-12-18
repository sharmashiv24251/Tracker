# Envo HQ — Content planner, Whiteboard, identity & notifications

Implementation plan and **binding contract** for the build agents. If you are an agent: read
the whole file, then do only the section assigned to you. File ownership is strict — other
agents are editing other files in this same working tree at the same time.

## 1. What we are building

The app becomes a three-space headquarters for a 3-person team (Shivansh, Saransh, Clara):

| Space | What it is |
| --- | --- |
| **Coding** | The existing task board. Unchanged in behaviour. |
| **Content** | Campaigns → projects (e.g. *No Stress Agents › LinkedIn content*). Two tabs: **References** (a repository of links / images / videos with comments) and **To-do** (a board: To do · Working · Done · Archive). Both tabs filter by campaign and project, plus "Unsorted". |
| **Whiteboard** | One shared, **finite** freeform board: sticky notes, text, pasted screenshots / photos, freehand pen. Not tied to any campaign. |

Cross-cutting:

- **Identity** — first visit asks "Who are you?" (people from the `people` table). Saved in
  `localStorage`. The current account is always visible in the top bar and can be switched
  ("View as Saransh"). There is no real auth; identity is a trusted client-side choice.
- **Comments** — threads on references and on tasks, authored as the current identity.
- **Mentions + notifications** — `@Shivansh` in a comment notifies Shivansh. A bell in the top
  bar shows the unread count; clicking a notification jumps straight to the reference / task.
- **Clara** is added as a third person.

## 2. Ground rules (all agents)

1. Obey `AGENTS.md` / `CLAUDE.md`. Before writing Convex code read
   `convex/_generated/ai/guidelines.md` in full. Before using any Next.js API you are not sure
   about, check `node_modules/next/dist/docs/`. This app is a single client-rendered page —
   keep it that way (no new routes, no server components work).
2. **The Convex deployment in `.env.local` is the one the live site uses.** Every
   `npx convex dev --once` is a production backend push. Therefore: never break or rename an
   existing public function or make an existing argument required; schema changes must be
   additive (new tables, new *optional* fields). The old frontend keeps calling
   `tasks.list({})`, `tasks.create({... projectId ...})`, etc. until the new one ships.
3. Match the existing design language exactly: Tailwind v4 tokens from `app/globals.css`
   (`bg-surface`, `text-muted-strong`, `border-border`, `bg-accent-soft text-accent`…),
   13px UI text, `rounded-lg`/`rounded-xl`, `card-shadow`, `font-heading` for titles,
   lucide icons at 13–16px, `animate-fade-up` / `animate-modal-in`. Light **and** dark mode
   (`prefers-color-scheme`) must both look right — never hard-code a colour that only works in
   one. Reuse `components/ui/*` (Modal, Button, Dropdown, ConfirmDialog, Avatar, ProjectIcon).
   Quality bar: calm, dense, precise — closer to Linear than to a template. Responsive down
   to 375px wide.
4. No new npm dependencies unless truly necessary (if so: `bun add`, and say so in your report).
5. Strict TypeScript, no `any`. Use `FunctionReturnType<typeof api.x.y>` for query result types.
6. Only touch files you own (section 7). `app/globals.css` is shared: append a clearly
   commented block at the end with `Edit`, never rewrite the file.
7. Verify with `bunx tsc --noEmit` and `bunx eslint <your files>`. Errors in files you do not
   own are another agent's work in progress — ignore them, do not "fix" them, mention them in
   your report. Do **not** run `next build`, do not start/stop dev servers, do not use the
   browser, do not `git commit` — the orchestrator does integration, QA and shipping.
8. Final report: files created/changed, any contract deviations (and why), anything unfinished.

## 3. Data model (`convex/schema.ts`)

Keep `taskStatus`. Add `export const spaceValidator = v.union(v.literal("coding"), v.literal("content"))`.

```ts
projects      { name, color }                                   // unchanged (coding projects)
people        { name }                                          // unchanged

campaigns        { name: string, color: string }                .index("by_name", ["name"])
campaignProjects { campaignId: id("campaigns"), name: string }  .index("by_campaignId", ["campaignId"])

tasks {                       // one task system, two spaces
  title, description?, status, assigneeId?, attachmentIds?,     // unchanged
  projectId?: id("projects"),                // now OPTIONAL (required only for coding)
  space?: spaceValidator,                    // missing === "coding"
  campaignId?: id("campaigns"),              // content only; missing === unsorted
  campaignProjectId?: id("campaignProjects"),
  createdById?: id("people"),
}  existing indexes + .index("by_space", ["space"])
                    + .index("by_campaignId", ["campaignId"])
                    + .index("by_campaignProjectId", ["campaignProjectId"])

subtasks      unchanged

references {
  kind: "link" | "image" | "video",
  url?: string,                 // link
  provider?: string,            // lib/links Provider, link only
  storageId?: id("_storage"),   // uploaded image / video
  mimeType?: string,
  title?: string,               // user editable; filled by unfurl when empty
  note?: string,                // "why this is a good reference"
  campaignId?: id("campaigns"),
  campaignProjectId?: id("campaignProjects"),
  addedById?: id("people"),
  unfurlStatus?: "pending" | "done" | "failed",
  siteName?, authorName?, description?: string,
  thumbnailUrl?: string,                    // remote fallback
  thumbnailStorageId?: id("_storage"),      // durable copy
  commentCount?: number,                    // denormalised
}  .index("by_campaignId", ["campaignId"]).index("by_campaignProjectId", ["campaignProjectId"])

comments {
  referenceId?: id("references"), taskId?: id("tasks"),   // exactly one is set
  authorId: id("people"), body: string, mentionIds: id("people")[],
}  .index("by_referenceId", ["referenceId"]).index("by_taskId", ["taskId"])

notifications {
  recipientId: id("people"), actorId: id("people"),
  kind: "mention" | "comment",
  referenceId?: id("references"), taskId?: id("tasks"), commentId?: id("comments"),
  excerpt: string, read: boolean,
}  .index("by_recipientId", ["recipientId"])
   .index("by_recipientId_and_read", ["recipientId", "read"])
   .index("by_commentId", ["commentId"])

whiteboardItems {
  kind: "sticky" | "text" | "image" | "stroke",
  x, y, w, h, z: number,          // board coordinates (see lib/whiteboard.ts)
  text?: string,
  color?: string,                 // sticky colour key / stroke colour key
  fontSize?: number,              // text items
  storageId?: id("_storage"),     // image
  points?: number[],              // stroke: flattened [x0,y0,x1,y1,…], each 0..1 inside the bbox
  strokeWidth?: number,
  authorId?: id("people"),
}
```

All people lookups must be null-safe (a person can be deleted).

## 4. Shared pure modules (no `@/` imports, no DOM — Convex imports them relatively)

### `lib/links.ts`
```ts
export type Provider = "youtube" | "instagram" | "x" | "reddit" | "linkedin" | "tiktok" | "web";
export const PROVIDER_LABEL: Record<Provider, string>;
export type ParsedLink = {
  url: string;              // normalised absolute http(s) URL
  provider: Provider;
  host: string;             // without "www."
  id: string | null;        // video id / tweet id / shortcode…
  embedUrl: string | null;  // iframe src when the provider can be embedded
  aspect: "video" | "vertical" | "post" | null;   // 16:9 · 9:16 · tall scrolling post
};
export function parseLink(input: string): ParsedLink | null;   // null when not a valid http(s) URL
export function looksLikeUrl(text: string): boolean;
```
Embeds: YouTube `watch?v= | youtu.be | shorts (vertical) | live | embed` →
`https://www.youtube-nocookie.com/embed/ID`; X/Twitter `/user/status/ID` →
`https://platform.twitter.com/embed/Tweet.html?id=ID&dnt=true`; Instagram `/p|reel|reels|tv/CODE`
→ `https://www.instagram.com/{p|reel}/CODE/embed/`; Reddit `/r/SUB/comments/ID/…` →
`https://embed.reddit.com/r/SUB/comments/ID/SLUG/?embed=true`; TikTok `/@user/video/ID` →
`https://www.tiktok.com/embed/v2/ID`; LinkedIn posts (`…-activity-<digits>-…`,
`/feed/update/urn:li:(activity|share|ugcPost):<digits>`) →
`https://www.linkedin.com/embed/feed/update/urn:li:…`. Everything else: `web`, no embed.

### `lib/mentions.ts`
```ts
export type MentionPerson = { _id: string; name: string };
/** "@handle" for a person: first name; full name without spaces if a first name is shared. */
export function mentionHandle(person: MentionPerson, people: MentionPerson[]): string;
export function extractMentionIds<T extends MentionPerson>(body: string, people: T[]): T["_id"][];
export type MentionSegment =
  | { type: "text"; text: string }
  | { type: "mention"; text: string; personId: string };
export function splitMentions(body: string, people: MentionPerson[]): MentionSegment[];
```
Case-insensitive, must be preceded by start/whitespace/punctuation and followed by a word boundary.

### `lib/whiteboard.ts`
`BOARD_WIDTH = 2400`, `BOARD_HEIGHT = 1500`, `MAX_ITEMS = 120`, `MAX_STROKE_POINTS = 600`,
`STICKY_COLORS` (keys: yellow, pink, blue, green, purple, orange → `{ bg, text }` hex pairs;
stickies stay light paper with dark ink in both themes), `STROKE_COLORS` (keys: ink, red, blue,
green, amber — `ink` renders as `var(--foreground)`).

### `lib/content.ts` (frontend only)
```ts
export type ContentFilter = {
  campaignId: Id<"campaigns"> | "unsorted" | null;   // null = everything
  projectId: Id<"campaignProjects"> | null;          // only meaningful with a real campaignId
};
export const EMPTY_FILTER: ContentFilter;
export function matchesFilter(
  item: { campaignId?: Id<"campaigns">; campaignProjectId?: Id<"campaignProjects"> },
  filter: ContentFilter,
): boolean;
```

## 5. Backend API contract (Convex public functions)

Existing `projects.*`, `subtasks.*`, `files.generateUploadUrl` stay as they are.

**people** — `list`, `create`, `update` unchanged. `remove` additionally deletes notifications
to/from that person.

**campaigns**
- `list()` → `(Doc<"campaigns"> & { projects: Doc<"campaignProjects">[] })[]` (campaigns by name, projects oldest first)
- `create({ name })` → id (colour cycles through a palette) · `update({ id, name?, color? })`
- `remove({ id })` — deletes its projects; references and tasks in it become unsorted
- `createProject({ campaignId, name })` → id · `updateProject({ id, name })`
- `removeProject({ id })` — clears `campaignProjectId` on references and tasks

**tasks** (backward compatible)
- `list({ space? })` — default `"coding"`; a task with no `space` is coding. Each item keeps
  today's shape and adds `campaign: Doc<"campaigns"> | null`, `campaignProject: Doc<"campaignProjects"> | null`.
- `get({ id })` — adds the same two fields.
- `create({ …today, projectId?, space?, campaignId?, campaignProjectId?, createdById? })` —
  coding requires `projectId`; content must not set `projectId`.
- `update({ …today, campaignId?: id | null, campaignProjectId?: id | null })` — changing/clearing
  the campaign clears a project that no longer belongs to it.
- `remove({ id })` — also deletes the task's comments and their notifications.

**references**
- `list()` → newest first (≤ 500). Each item: the doc plus `mediaUrl: string | null`
  (uploaded image/video), `thumbUrl: string | null` (stored thumbnail, else `thumbnailUrl`),
  `addedBy: { _id, name } | null`, `campaign`, `campaignProject` (docs or null).
- `get({ id })` → same shape or `null`.
- `create({ kind, url?, storageId?, mimeType?, title?, note?, campaignId?, campaignProjectId?, addedById? })`
  → id. Links: validated + normalised with `parseLink`, `provider` set, `unfurlStatus: "pending"`,
  and `internal.unfurl.run` scheduled immediately.
- `update({ id, title?, note?, campaignId?: id | null, campaignProjectId?: id | null })`
- `remove({ id })` — deletes stored files, comments and notifications of the reference.
- `refreshPreview({ id })` — reschedules the unfurl.

**unfurl** (`convex/unfurl.ts`, internal action, default runtime, `fetch` only)
Per provider: YouTube / TikTok / X / Reddit oEmbed endpoints first; otherwise (and as fallback)
fetch the page (8s timeout, ≤ 512KB, browser-like UA) and regex-parse `og:*`, `twitter:*`,
`<title>`, `meta[name=description]`. YouTube thumbnail fallback
`https://i.ytimg.com/vi/ID/hqdefault.jpg`. Download the thumbnail (≤ 5MB, image/*) into Convex
storage so previews never rot. Write the result with an internal mutation; never overwrite a
title the user typed; on any failure set `unfurlStatus: "failed"` (the card still renders from
`provider` + URL). Only http/https.

**comments**
- `list({ referenceId? , taskId? })` → oldest first: doc plus `author: { _id, name } | null`
- `add({ referenceId?, taskId?, authorId, body })` → id. Server computes `mentionIds` with
  `extractMentionIds`, bumps `references.commentCount`, and inserts notifications:
  `mention` for every mentioned person except the author; `comment` for the reference's
  `addedById` / the task's `assigneeId` and `createdById` when they are neither the author nor
  already mentioned. `excerpt` = first ~140 chars of the body.
- `remove({ id })` — deletes the comment and its notifications, fixes the count.

**notifications**
- `list({ recipientId })` → newest first (≤ 50):
  `{ _id, _creationTime, kind, read, excerpt, actor: { _id, name } | null,
     target: { kind: "reference", id, title } | { kind: "task", id, title, space: "coding" | "content" } | null }`
- `unreadCount({ recipientId })` → number (capped at 99)
- `markRead({ id })` · `markAllRead({ recipientId })`

**whiteboard**
- `list()` → all items (≤ `MAX_ITEMS`): doc plus `url: string | null` (image) and `authorName: string | null`
- `create({ kind, x, y, w, h, z, text?, color?, fontSize?, storageId?, points?, strokeWidth?, authorId? })`
  → id; throws `"Board is full"` at `MAX_ITEMS`
- `update({ id, x?, y?, w?, h?, z?, text?, color?, fontSize?, points? })` · `remove({ id })` (deletes the stored image)

**seed / migrations**
- `seed:run` (internal, idempotent): ensure a person named "Clara"; if `campaigns` is empty create
  **No Stress Agents** and **Gudnweird**, each with projects *LinkedIn content*, *X content*, *Reddit content*.
- `migrations:backfillTaskSpace` (internal): set `space: "coding"` on tasks that lack it.

## 6. Frontend contract

### Identity — `lib/identity.tsx`
```ts
export function IdentityProvider(props: { children: ReactNode }): JSX.Element;
export function useIdentity(): {
  ready: boolean;                         // people loaded and localStorage read
  me: Doc<"people"> | null;
  people: Doc<"people">[];
  setMe: (id: Id<"people"> | null) => void;
};
export function useMe(): Doc<"people">;   // for code rendered inside the gate; throws if unset
```
`localStorage` key `tack:me`. A stored id that no longer exists counts as unset.

### Navigation — `lib/nav.tsx` (in memory; a fresh load still lands on the portal)
```ts
export type Space = "coding" | "content" | "whiteboard";
export type ContentTab = "references" | "todo";
export function NavProvider(props: { children: ReactNode }): JSX.Element;
export function useNav(): {
  space: Space | null;                    // null = welcome portal
  contentTab: ContentTab;
  referenceId: Id<"references"> | null;   // reference whose detail is open
  taskId: Id<"tasks"> | null;             // task whose modal should open
  go: (to: Partial<{ space: Space | null; contentTab: ContentTab;
                     referenceId: Id<"references"> | null; taskId: Id<"tasks"> | null }>) => void;
};
```
`go` merges; switching `space` clears `referenceId`/`taskId` unless they are passed in the same call.

### Components and their props
| Component | Path | Props |
| --- | --- | --- |
| `TopBar` | `components/shell/TopBar.tsx` | — (title/home, space switcher, bell, account) |
| `WhoAreYou` | `components/shell/WhoAreYou.tsx` | — (full-screen gate) |
| `AccountSwitcher` | `components/shell/AccountSwitcher.tsx` | — |
| `NotificationBell` | `components/shell/NotificationBell.tsx` | — |
| `CodingSpace` | `components/coding/CodingSpace.tsx` | — |
| `ContentSpace` | `components/content/ContentSpace.tsx` | — (tabs + shared filter bar) |
| `CampaignFilterBar` | `components/content/campaigns/CampaignFilterBar.tsx` | `{ value: ContentFilter; onChange(f): void }` |
| `CampaignPicker` | `components/content/campaigns/CampaignPicker.tsx` | `{ campaignId: Id<"campaigns"> \| null; projectId: Id<"campaignProjects"> \| null; onChange(v: { campaignId; projectId }): void }` — one dropdown: Unsorted / Campaign / Campaign › Project |
| `CampaignLabel` | same file | `{ campaign: Doc<"campaigns"> \| null; project: Doc<"campaignProjects"> \| null; size?: "xs" \| "sm" }` — chip for cards |
| `CampaignsModal` | `components/content/campaigns/CampaignsModal.tsx` | `{ open; onClose }` — add / rename / delete campaigns and their projects |
| `PlatformIcon` | `components/ui/PlatformIcon.tsx` | `{ platform: Provider \| string; size?: number; className? }` + `platformFromName(name): Provider \| null` (so "LinkedIn content" gets the LinkedIn glyph). Inline SVG brand glyphs. |
| `ReferencesView` | `components/content/references/ReferencesView.tsx` | `{ filter: ContentFilter }` |
| `ContentTodoView` | `components/content/todo/ContentTodoView.tsx` | `{ filter: ContentFilter }` |
| `CommentThread` | `components/comments/CommentThread.tsx` | `{ target: { kind: "reference"; id: Id<"references"> } \| { kind: "task"; id: Id<"tasks"> }; className?: string }` |
| `WhiteboardSpace` | `components/whiteboard/WhiteboardSpace.tsx` | — (fills the area under the top bar) |

Layout: `app/page.tsx` → providers → gate → portal or `TopBar` + the active space. Each space
fills the remaining viewport height (`flex-1 min-h-0`) and renders its own toolbar row.

## 7. Work packages and file ownership

### Wave 1 (parallel)

**BE — backend.** Owns `convex/**` (except `_generated`), `lib/links.ts`, `lib/mentions.ts`,
`lib/whiteboard.ts`. Order: schema → `campaigns.ts` → the rest, running `npx convex codegen`
early so frontend agents get types. Then push (`npx convex dev --once`), run `seed:run` and
`migrations:backfillTaskSpace`, and smoke-test every module with `npx convex run` (create →
list → update → remove; a link reference end-to-end through unfurl for a YouTube URL and a
generic article; a comment with a mention producing a notification). Clean up test data.

**SHELL — app shell, identity, navigation, campaign UI kit.** Owns `app/**`, `lib/identity.tsx`,
`lib/nav.tsx`, `lib/content.ts`, `components/shell/**`, `components/coding/**`,
`components/content/ContentSpace.tsx`, `components/content/campaigns/**`,
`components/ui/PlatformIcon.tsx`, `components/ui/Avatar.tsx`, `components/Portal.tsx`,
`components/PeopleModal.tsx`; deletes `components/Header.tsx`, `components/FolderSwitcher.tsx`,
`components/ContentComingSoon.tsx`. Also creates **stubs** with the final prop signatures for
`ReferencesView`, `ContentTodoView`, `CommentThread`, `NotificationBell` (wave 2 replaces them).
Part A (no new backend needed): providers, gate, top bar, account switcher, portal with three
cards, `CodingSpace` (the current board moved out of `page.tsx`/`Header.tsx` with identical
behaviour). Part B (needs `api.campaigns`): `ContentSpace`, filter bar, picker, campaigns modal.

**WB — whiteboard.** Owns `components/whiteboard/**`, `lib/image.ts`, `lib/useUploadImage.ts`.
Create `WhiteboardSpace.tsx` first (SHELL imports it). Spec in section 8.

### Wave 2 (parallel, after wave 1 is verified)

**REFS — references repository.** Owns `components/content/references/**`,
`lib/useUploadFile.ts`; may adjust `convex/references.ts`, `convex/unfurl.ts`, `lib/links.ts`.

**TODO — content to-do + task system in two spaces.** Owns `lib/status.ts`,
`components/TaskModal.tsx`, `Board.tsx`, `Column.tsx`, `TaskCard.tsx`, `MobileTaskList.tsx`,
`pickers.tsx`, `StatusBadge.tsx`, `components/content/todo/**`, and may edit
`components/coding/CodingSpace.tsx`; may adjust `convex/tasks.ts`.

**COMMS — comments, mentions, notifications UI.** Owns `components/comments/**`,
`components/shell/NotificationBell.tsx`; may adjust `convex/comments.ts`,
`convex/notifications.ts`, `lib/mentions.ts`.

### Wave 3 — orchestrator
Typecheck, lint, production build, browser QA of every flow in light/dark and at mobile width,
fix rounds, commit, push `main` (Vercel deploys), verify the live site.

## 8. Feature specs

### 8.1 Shell & identity
- Gate: centred "Who are you?" with one large button per person (avatar + first name), same
  visual family as the portal. Picking one stores it and continues.
- Top bar (sticky, blurred like today's header): home/title button → portal; space switcher
  (Coding · Content · Whiteboard); right side: bell, then the account control — avatar + first
  name + chevron, always visible, opening a menu titled "Viewing as" with a "View as <name>"
  row per person (current one checked) and "Manage people".
- Portal: three cards (Coding "Tasks & board", Content "References & to-dos", Whiteboard "Shared scratch space").
- Coding keeps every current behaviour (filters, People/Projects buttons, + Task, board, mobile list).
- New tasks default their assignee to the current identity (today it hard-codes Shivansh).
- Avatar colour for Clara.

### 8.2 Campaigns
- `CampaignFilterBar`: "All" · one chip per campaign (colour dot) · "Unsorted". With a campaign
  selected a second group appears: "All projects" · one chip per project (platform glyph).
  Horizontally scrollable on small screens, like the coding project chips.
- `CampaignsModal`: campaigns as groups; inline rename; add campaign; add / rename / delete
  projects inside each; delete with `ConfirmDialog` explaining that items become unsorted.
- `ContentSpace`: toolbar = [References | To-do] segmented control, the filter bar, a
  "Campaigns" button opening the modal. The filter is shared by both tabs.

### 8.3 References
- Grid of cards (CSS-columns masonry, 1–4 columns). Card: media (uploaded image; video with a
  play badge; link thumbnail; or a provider-tinted placeholder with the big glyph), provider
  badge, title (fallback: host), author / site, note snippet, `CampaignLabel`, added-by avatar,
  relative time, comment count. Pending unfurl shows a subtle shimmer.
- Adding: an "Add reference" button **and** paste anywhere in the view (when no input is
  focused) **and** drag-and-drop. All open the same compact composer modal, prefilled: a link
  field with live provider detection (`parseLink`) *or* the dropped/pasted file preview; note;
  `CampaignPicker` defaulting to the current filter; Save (Enter / ⌘↵). Several files dropped
  at once → one reference each. Images are compressed client-side (max 2048px, WebP); videos
  upload as-is, capped at 100MB with a clear error.
- Detail (opens when `nav.referenceId` is set; closing clears it): large modal, media left /
  top — live embed iframe from `parseLink` sized by `aspect`, `<video controls>`, or the image
  (click → existing `ImageLightbox`); meta right / below — editable title and note,
  `CampaignPicker`, "Open original" link, added by + date, refresh preview, delete (confirm);
  then `<CommentThread target={{ kind: "reference", id }} />`.
- Filtering via `matchesFilter`; friendly empty states ("Nothing saved for X yet — paste a link").

### 8.4 Content to-do
- Statuses for content: `todo` "To do", `in_progress` **"Working"**, `done` "Done",
  `archived` "Archive" (no On Hold). `lib/status.ts` exposes per-space status lists and labels;
  coding is unchanged.
- `ContentTodoView`: same board (desktop) / list (mobile) as coding, fed by
  `tasks.list({ space: "content" })` filtered with `matchesFilter`, plus assignee avatars filter
  and "+ Task". Cards show `CampaignLabel` instead of the coding project.
- `TaskModal` takes `space`; in content it shows `CampaignPicker` instead of the project picker
  and the content status list; new content tasks default to the active filter's
  campaign/project. `TaskEditor` gets `<CommentThread target={{ kind: "task", id }} />` at the
  bottom in both spaces.
- `nav.taskId` opens the task modal in the matching space (used by notifications).
- Board drag-and-drop keeps its optimistic update (query args now include `space`).

### 8.5 Comments, mentions, notifications
- `CommentThread`: list (avatar, name, relative time, body with highlighted mentions, delete on
  your own comments) and a composer. Typing `@` opens an inline suggestion list of people
  (arrow keys, Enter/Tab to insert `@handle`, Esc to close). Enter sends, Shift+Enter newline.
  Posts as the current identity; URLs in bodies are linkified.
- `NotificationBell`: bell with an unread badge; popover (portal, like `Dropdown`) listing
  notifications — actor avatar, "**Saransh** mentioned you in *title*" / "commented on *title*",
  excerpt, relative time, unread dot; "Mark all read". Clicking one marks it read and calls
  `nav.go(...)` to the reference detail or the task modal. Reactive (Convex live query), and
  the tab title gets a "(n) " prefix while there are unread items. Switching identity switches
  the feed.

### 8.6 Whiteboard
- A fixed `BOARD_WIDTH × BOARD_HEIGHT` sheet (dot grid, visible edge, soft shadow) inside a
  pannable, zoomable viewport. Zoom range: "whole board fits" … 200%; panning is clamped so the
  sheet can never be lost. Wheel pans, ⌘/ctrl+wheel and pinch zoom at the pointer, space-drag /
  middle-drag / Hand tool pans. Zoom controls: − / % / + / Fit.
- Floating toolbar: Select (V), Hand (H), Sticky (S), Text (T), Pen (P), Image (I → file picker).
  Click on the sheet with Sticky/Text places one and starts editing. Paste an image → image
  item at the viewport centre; paste plain text → sticky. Drop image files → items at the drop point.
- Items: move by dragging (clamped inside the sheet), resize with a corner handle (images keep
  aspect), double-click to edit text, Delete/Backspace removes, Esc deselects. A small context
  bar above the selection: colour swatches (sticky / stroke), text size (text), bring to front,
  delete. Stickies show the author's initials in a corner. Pen draws smooth freehand strokes
  (decimate to `MAX_STROKE_POINTS`, normalise into the bbox) with colour + 3 widths.
- Sync: `useQuery(api.whiteboard.list)`; while dragging / typing keep a local override and
  commit on pointer-up (text: debounced ~400ms and on blur); optimistic create/update/remove so
  nothing flickers. Everyone sees the same board live.
- Finite on purpose: a quiet "37 / 120" capacity chip; at the limit, adding is disabled with
  "The board is full — clear something first."
- Images go through `compressImageToWebp` (add a `maxDimension` option, default stays 1024;
  whiteboard uses 1600).
- Works with touch (pointer events; pinch zoom; toolbar reachable at 375px).

## 9. Rollout
1. Backend is pushed during wave 1 (additive, old frontend unaffected); seed + backfill run.
2. Frontend ships by pushing `main` → Vercel production build.
3. Note for later: the live site uses the Convex *dev* deployment; the Convex prod deployment
   is empty. Not changed in this project.
