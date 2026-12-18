/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as campaigns from "../campaigns.js";
import type * as channels from "../channels.js";
import type * as comments from "../comments.js";
import type * as drive from "../drive.js";
import type * as fileRefs from "../fileRefs.js";
import type * as files from "../files.js";
import type * as gcs from "../gcs.js";
import type * as helpers from "../helpers.js";
import type * as migrations from "../migrations.js";
import type * as notifications from "../notifications.js";
import type * as people from "../people.js";
import type * as projects from "../projects.js";
import type * as projectsSeed from "../projectsSeed.js";
import type * as recipes from "../recipes.js";
import type * as references from "../references.js";
import type * as seed from "../seed.js";
import type * as subtasks from "../subtasks.js";
import type * as tasks from "../tasks.js";
import type * as unfurl from "../unfurl.js";
import type * as whiteboard from "../whiteboard.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  campaigns: typeof campaigns;
  channels: typeof channels;
  comments: typeof comments;
  drive: typeof drive;
  fileRefs: typeof fileRefs;
  files: typeof files;
  gcs: typeof gcs;
  helpers: typeof helpers;
  migrations: typeof migrations;
  notifications: typeof notifications;
  people: typeof people;
  projects: typeof projects;
  projectsSeed: typeof projectsSeed;
  recipes: typeof recipes;
  references: typeof references;
  seed: typeof seed;
  subtasks: typeof subtasks;
  tasks: typeof tasks;
  unfurl: typeof unfurl;
  whiteboard: typeof whiteboard;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
