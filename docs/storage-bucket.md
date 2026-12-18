# Storage bucket: `envo-hq-files`

This file documents one Google Cloud Storage bucket. It is kept in two repositories on purpose:

- **The Envo HQ tracker** (repo `Tracker`, live at https://tracker-bay-five.vercel.app) — the app that **uses** the bucket.
- **The LeadGen project** — the app whose Google Cloud project (`leadgen-501916`) **hosts** the bucket and pays for it.

If you are reading this in the LeadGen repo: this bucket is not part of LeadGen. LeadGen code must not read, write, reconfigure or delete it. See [Rules for the LeadGen project](#rules-for-the-leadgen-project).

There are no secrets in this file.

## At a glance

| | |
|---|---|
| Bucket | `gs://envo-hq-files` |
| Google Cloud project | `leadgen-501916` ("Leadgen") |
| Region | `asia-south1` (Mumbai), single region |
| Storage class | Standard |
| Created | 2026-12-18 |
| Labels | `app=envo-hq-tracker`, `purpose=user-uploads` |
| Used by | Envo HQ tracker only (its Convex backend and its web pages) |
| Holds | Every file people upload in the tracker: attachments on tasks, comments, references and the whiteboard, plus everything in the shared Drive space |
| Size limit | None. A bucket grows as files are added; cost is per GB stored |
| Service account | `envo-hq-files@leadgen-501916.iam.gserviceaccount.com` |

## Why it exists

The tracker used to keep uploads in Convex file storage, which is small on the current plan, so images were shrunk before upload. The team wanted full-quality originals, video and arbitrary files, and has Google Cloud credits on the LeadGen project. So uploads moved to this bucket on 2026-12-18. Convex still holds all the app's data; only file bytes live here.

## Access model

- **Public read by exact link.** `allUsers` has `roles/storage.legacyObjectReader`, which allows fetching one object by its full URL and nothing else. Anonymous listing is denied. Object names contain a random UUID, so a file is reachable only by someone who was given its link. This matches the tracker itself, which has no login.
- **Writes and deletes** go only through the service account above. It has `roles/storage.objectAdmin` **on this bucket only** and no project-level roles, so it cannot touch anything else in `leadgen-501916`.
- **Uniform bucket-level access** is on (no per-object ACLs).
- **CORS** allows `GET`, `HEAD`, `PUT` from `https://tracker-bay-five.vercel.app` and `http://localhost:3000`. A new site origin (for example a custom domain) must be added here or browser uploads from it will fail.
- **Soft delete** is on with the default 7 days: a deleted object can be restored for a week, and is billed for that week.

## How the tracker uses it

Upload (browser → bucket directly; file bytes never pass through Convex):

1. The page calls the Convex action `files.createUpload` with the area, content type, size and file name.
2. Convex checks the type and size and returns a V4 **signed PUT URL** valid for a short time, plus the exact headers to send.
3. The browser PUTs the original file, untouched, to that URL. For large images it also uploads a smaller WebP preview (longest side 1600 px).
4. The page calls `files.finalize`, which records the file in the Convex `files` table. Tasks, comments, references and whiteboard items point at that row.

Read:

- Pages load files straight from `https://storage.googleapis.com/envo-hq-files/<key>`. Lists and thumbnails use the preview; the full-screen viewer and "Open original" use the original.
- The Download button calls `files.downloadUrl`, which returns a signed link valid for 5 minutes that downloads the original under its original file name.

Delete:

- When a task, comment, reference, whiteboard image or attachment is removed, Convex deletes the `files` row and schedules `files.deleteObjects`, which removes the object (and its preview) from the bucket.

### Object layout

```
<area>/<yyyy>/<mm>/<uuid>.<ext>            the original
<area>/<yyyy>/<mm>/<uuid>.preview.webp     optional display preview
```

`<area>` is one of `tasks`, `comments`, `references`, `whiteboard`, `drive` (the shared Drive space), or `unfurl` (thumbnails the backend fetches for pasted links).

### Limits enforced by the app

- Images: 50 MB each. Any other file: 1 GB each. Previews: 5 MB.
- Drive files: up to 5 GB each, any type (images there are not held to the 50 MB cap).
- Task and whiteboard uploads accept images only. Comments, references and Drive accept any file type.
- The signed upload URL is bound to the exact file size and content type.
- Objects are stored with `Cache-Control: private, max-age=31536000, immutable`, so browsers cache them but Google's edge cache does not, and a deleted file stops being served immediately.

### Where things live in the Tracker repo

| What | Where |
|---|---|
| Signing, key layout, limits | `convex/gcs.ts` |
| Upload, finalize, download and delete functions | `convex/files.ts` |
| Resolving a file to URLs, shared delete helper | `convex/fileRefs.ts` |
| `files` table | `convex/schema.ts` |
| Browser upload and download hooks | `lib/upload.ts`, `lib/image.ts` |
| Drive folders and files (the `driveFolders` and `driveFiles` tables) | `convex/drive.ts`, `components/drive/`, `lib/driveUploads.tsx` |
| One-off migration from Convex storage | `convex/migrations.ts` |

### Configuration

Two environment variables on the tracker's Convex deployment (`scrupulous-goldfinch-774`, the one the live site uses):

- `GCS_BUCKET` — `envo-hq-files`
- `GCS_SERVICE_ACCOUNT_JSON` — the service account's JSON key. It exists only there; no copy is kept on disk or in any repository.

If either is missing, uploads fail with "File storage is not configured". Nothing is needed on Vercel.

## Current state (2026-12-18)

- All uploads in the tracker go to this bucket.
- The 11 files that existed in Convex storage were copied here, each verified byte-for-byte against its original (SHA-256, size and content type), and then removed from Convex storage. The bucket held 11 objects, about 1.3 MB, after the move.

## Planned, not done yet

- **Remove the legacy Convex-storage code path.** The backend still accepts old Convex file ids so that browser tabs opened before the switch keep working. Once nobody is on the old page, the schema can be narrowed to bucket files only and `files.generateUploadUrl` plus the migration functions removed. If an old tab does upload to Convex storage in the meantime, re-running `migrations:migrateStorageToGcs` moves it.
- **Sweep orphaned uploads.** A file that is uploaded but never attached (for example the tab is closed mid-send) stays in the bucket with a `files` row. There is no cleanup job yet.
- **No lifecycle rules and no budget alert** are configured. Nothing is ever auto-deleted or moved to a colder class.
- **Resumable uploads** are not implemented; a very large upload restarts from zero if the connection drops.

## Costs

Billed to the LeadGen project's billing account. Filter billing reports by label `app=envo-hq-tracker` to separate it from LeadGen's own usage.

- Storage: roughly $0.02–0.025 per GB per month in this region, so 100 GB is about $2–2.50 a month.
- Downloads to the internet: roughly $0.12 per GB.
- Uploads and requests: negligible at this scale.

Check current pricing before relying on these figures.

## Rules for the LeadGen project

- Do not delete, rename or empty the bucket, and do not delete the `envo-hq-files` service account or its key. The tracker stops working if any of these go.
- Do not change the bucket's IAM policy, public-access setting, CORS or lifecycle rules. In particular, do not enforce public access prevention on it or at project level: every image and file in the tracker would stop loading.
- Do not store LeadGen data in it, and do not reuse its service account. If LeadGen needs storage, create a separate bucket and a separate service account.
- Exclude it from any project-wide cleanup, infrastructure-as-code import, or "delete unused resources" script.
- An organization policy that blocks public buckets or service-account keys in `leadgen-501916` would break the tracker; check this document before applying one.

## Common operations

Run these as someone with access to `leadgen-501916`.

See how much is stored:

```bash
gcloud storage du -s gs://envo-hq-files
```

Add another site origin for uploads (edit the origin list, then apply):

```bash
gcloud storage buckets update gs://envo-hq-files --cors-file=cors.json
```

Restore a file deleted in the last 7 days. List soft-deleted objects to find its generation number, then restore that generation (check `gcloud storage restore --help` for the exact form in your gcloud version):

```bash
gcloud storage ls --soft-deleted --recursive gs://envo-hq-files
```

```bash
gcloud storage restore "gs://envo-hq-files/<key>#<generation>"
```

Rotate the service-account key: create a new key for `envo-hq-files@leadgen-501916.iam.gserviceaccount.com`, set it as `GCS_SERVICE_ACCOUNT_JSON` on the tracker's Convex deployment, confirm an upload works, then delete the old key in Google Cloud.
