// Pure @mention helpers shared by the frontend and Convex. No DOM, no `@/` imports.

export type MentionPerson = { _id: string; name: string };

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

function compact(name: string): string {
  return name.trim().replace(/\s+/g, "");
}

/** "@handle" for a person: first name; full name without spaces if a first name is shared. */
export function mentionHandle(person: MentionPerson, people: MentionPerson[]): string {
  const first = firstName(person.name);
  const shared = people.some(
    (p) => p._id !== person._id && firstName(p.name).toLowerCase() === first.toLowerCase(),
  );
  return `@${shared || !first ? compact(person.name) : first}`;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type Candidate<T extends MentionPerson> = { person: T; token: string };

/**
 * Every token that resolves to a person: their handle (first name, or full name if shared)
 * and their full name without spaces. Longest tokens first so "@ShivanshSharma" wins over
 * "@Shivansh".
 */
function candidates<T extends MentionPerson>(people: T[]): Candidate<T>[] {
  const list: Candidate<T>[] = [];
  const seen = new Set<string>();
  for (const person of people) {
    const tokens = [mentionHandle(person, people).slice(1), compact(person.name)];
    for (const token of tokens) {
      const key = token.toLowerCase();
      if (!token || seen.has(key)) continue;
      seen.add(key);
      list.push({ person, token });
    }
  }
  return list.sort((a, b) => b.token.length - a.token.length);
}

function mentionRegex<T extends MentionPerson>(cands: Candidate<T>[]): RegExp | null {
  if (cands.length === 0) return null;
  const alt = cands.map((c) => escapeRegExp(c.token)).join("|");
  // Preceded by start / whitespace / punctuation (not a word char, so emails don't match);
  // followed by a word boundary.
  return new RegExp(`(^|[^\\p{L}\\p{N}_@])@(${alt})(?![\\p{L}\\p{N}_])`, "giu");
}

/** Ids of the people mentioned in `body`, in order of first appearance, deduplicated. */
export function extractMentionIds<T extends MentionPerson>(body: string, people: T[]): T["_id"][] {
  const ids: T["_id"][] = [];
  for (const seg of splitMentions(body, people)) {
    if (seg.type === "mention" && !ids.includes(seg.personId as T["_id"])) {
      ids.push(seg.personId as T["_id"]);
    }
  }
  return ids;
}

export type MentionSegment =
  | { type: "text"; text: string }
  | { type: "mention"; text: string; personId: string };

/** Splits a body into plain text and mention segments (mention text includes the "@"). */
export function splitMentions(body: string, people: MentionPerson[]): MentionSegment[] {
  const cands = candidates(people);
  const re = mentionRegex(cands);
  if (!re || !body) return body ? [{ type: "text", text: body }] : [];
  const byToken = new Map(cands.map((c) => [c.token.toLowerCase(), c.person]));
  const out: MentionSegment[] = [];
  let last = 0;
  for (const match of body.matchAll(re)) {
    const prefix = match[1] ?? "";
    const token = match[2] ?? "";
    const start = (match.index ?? 0) + prefix.length;
    const person = byToken.get(token.toLowerCase());
    if (!person) continue;
    if (start > last) out.push({ type: "text", text: body.slice(last, start) });
    const end = start + 1 + token.length;
    out.push({ type: "mention", text: body.slice(start, end), personId: person._id });
    last = end;
  }
  if (last < body.length) out.push({ type: "text", text: body.slice(last) });
  return out;
}
