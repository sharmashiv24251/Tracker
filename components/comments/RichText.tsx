"use client";

import { Fragment, ReactNode } from "react";
import { MentionPerson, splitMentions } from "@/lib/mentions";

const URL_RE = /\bhttps?:\/\/[^\s<>"]+/gi;
// Punctuation that usually ends a sentence rather than a URL.
const TRAILING_CHAR = /[.,!?;:'")\]}]/;

function linkify(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_RE)) {
    let url = match[0];
    const start = match.index ?? 0;
    // Strip trailing punctuation one char at a time, but keep a closing paren that balances
    // one inside the URL (e.g. Wikipedia links).
    while (url.length > 0 && TRAILING_CHAR.test(url[url.length - 1])) {
      if (url.endsWith(")")) {
        const opens = (url.match(/\(/g) ?? []).length;
        const closes = (url.match(/\)/g) ?? []).length;
        if (opens >= closes) break;
      }
      url = url.slice(0, -1);
    }
    if (!url.replace(/^https?:\/\//i, "")) continue;
    if (start > last) out.push(text.slice(last, start));
    out.push(
      <a
        key={`${keyPrefix}-${start}`}
        href={url}
        target="_blank"
        rel="noreferrer noopener"
        onClick={(e) => e.stopPropagation()}
        className="break-all text-accent underline decoration-accent/40 underline-offset-2 transition-colors hover:decoration-accent"
      >
        {url}
      </a>,
    );
    last = start + url.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Comment text: highlighted @mentions, clickable URLs, preserved line breaks (via CSS). */
export function RichText({
  body,
  people,
  meId,
  linkify: withLinks = true,
}: {
  body: string;
  people: MentionPerson[];
  meId?: string | null;
  linkify?: boolean;
}) {
  const segments = splitMentions(body, people);
  return (
    <>
      {segments.map((seg, i) => {
        if (seg.type === "mention") {
          const isMe = seg.personId === meId;
          return (
            <span
              key={i}
              className={`rounded px-1 font-medium ${
                isMe
                  ? "bg-accent-soft font-semibold text-accent ring-1 ring-inset ring-accent/40"
                  : "bg-accent-soft text-accent"
              }`}
            >
              {seg.text}
            </span>
          );
        }
        return <Fragment key={i}>{withLinks ? linkify(seg.text, String(i)) : seg.text}</Fragment>;
      })}
    </>
  );
}
