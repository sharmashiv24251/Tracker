import { Fragment, ReactNode } from "react";

/**
 * A small, safe Markdown renderer for the light Markdown we write ourselves (project pages):
 * `#`/`##`/`###` headings, `-`/`*` bullets (indent two spaces to nest one level), `1.` lists,
 * `>` callouts, ``` code blocks, `|` tables, and inline **bold**, *italic*, `code`,
 * [links](https://…) and bare URLs. Everything else is plain text; no HTML is ever injected.
 */

const INLINE_RE =
  /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)\s]+\)|\bhttps?:\/\/[^\s<>"')]+[^\s<>"').,;:!?]|(?<![\w*])\*[^*\s][^*]*\*(?![\w*]))/g;

const linkClass =
  "text-accent underline decoration-accent/40 underline-offset-2 transition-colors hover:decoration-accent break-words";

export function renderInline(text: string, key = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(INLINE_RE)) {
    const token = m[0];
    const start = m.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    const k = `${key}-${n++}`;
    if (token.startsWith("**")) {
      out.push(
        <strong key={k} className="font-semibold text-foreground">
          {renderInline(token.slice(2, -2), k)}
        </strong>,
      );
    } else if (token.startsWith("`")) {
      out.push(
        <code
          key={k}
          className="rounded-md border border-border bg-background px-1 py-px font-mono text-[0.88em] text-foreground"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const close = token.indexOf("](");
      out.push(
        <a key={k} href={token.slice(close + 2, -1)} target="_blank" rel="noreferrer noopener" className={linkClass}>
          {token.slice(1, close)}
        </a>,
      );
    } else if (token.startsWith("http")) {
      out.push(
        <a key={k} href={token} target="_blank" rel="noreferrer noopener" className={`${linkClass} break-all`}>
          {token.replace(/^https?:\/\//, "")}
        </a>,
      );
    } else {
      out.push(<em key={k}>{renderInline(token.slice(1, -1), k)}</em>);
    }
    last = start + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "para"; text: string }
  | { kind: "list"; ordered: boolean; items: { text: string; children: string[] }[] }
  | { kind: "quote"; text: string }
  | { kind: "code"; text: string }
  | { kind: "table"; head: string[]; rows: string[][] };

const BULLET = /^(\s*)(?:[-*]|\d+[.)])\s+(.*)$/;

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());
}

function parse(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }
    if (trimmed.startsWith("```")) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) body.push(lines[i++]);
      i++;
      blocks.push({ kind: "code", text: body.join("\n") });
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2] });
      i++;
      continue;
    }
    if (trimmed.startsWith("|") && lines[i + 1]?.trim().match(/^\|?[\s:-]+(\|[\s:-]+)+\|?$/)) {
      const head = cells(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(cells(lines[i++]));
      blocks.push({ kind: "table", head, rows });
      continue;
    }
    if (trimmed.startsWith(">")) {
      const body: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        body.push(lines[i++].trim().replace(/^>\s?/, ""));
      }
      blocks.push({ kind: "quote", text: body.join("\n") });
      continue;
    }
    const bullet = BULLET.exec(line);
    if (bullet && bullet[1].length < 2) {
      const ordered = /^\s*\d/.test(line);
      const items: { text: string; children: string[] }[] = [];
      while (i < lines.length) {
        const m = BULLET.exec(lines[i]);
        if (m && m[1].length >= 2 && items.length) {
          items[items.length - 1].children.push(m[2]);
        } else if (m && m[1].length < 2 && /^\s*\d/.test(lines[i]) === ordered) {
          items.push({ text: m[2], children: [] });
        } else if (!m && lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) {
          // A wrapped continuation line of the last item.
          items[items.length - 1].text += ` ${lines[i].trim()}`;
        } else break;
        i++;
      }
      blocks.push({ kind: "list", ordered, items });
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s|```|>|\|)/.test(lines[i].trim()) &&
      !(BULLET.test(lines[i]) && (BULLET.exec(lines[i])?.[1].length ?? 9) < 2)
    ) {
      para.push(lines[i++].trim());
    }
    blocks.push({ kind: "para", text: para.join("\n") });
  }
  return blocks;
}

function withBreaks(text: string, key: string): ReactNode[] {
  return text.split("\n").flatMap((part, i) => {
    const nodes = renderInline(part, `${key}-${i}`);
    return i === 0 ? nodes : [<br key={`${key}-br-${i}`} />, ...nodes];
  });
}

/** Renders light Markdown as tidy, readable blocks. */
export function Markdown({ text, className = "" }: { text: string; className?: string }) {
  const blocks = parse(text);
  return (
    <div className={`space-y-3 text-[13.5px] leading-relaxed text-muted-strong ${className}`}>
      {blocks.map((b, i) => {
        const key = `b${i}`;
        switch (b.kind) {
          case "heading":
            return (
              <h4
                key={key}
                className={`pt-1 font-heading font-bold text-foreground [font-stretch:105%] ${
                  b.level <= 2 ? "text-[15px]" : "text-[13.5px]"
                }`}
              >
                {renderInline(b.text, key)}
              </h4>
            );
          case "para":
            return <p key={key}>{withBreaks(b.text, key)}</p>;
          case "quote":
            return (
              <div
                key={key}
                className="rounded-xl border border-status-hold/25 bg-status-hold-bg/60 px-3.5 py-2.5 text-[13px]"
              >
                {withBreaks(b.text, key)}
              </div>
            );
          case "code":
            return (
              <pre
                key={key}
                className="overflow-x-auto rounded-xl border border-border bg-background px-3.5 py-3 font-mono text-[12px] leading-[1.65] text-foreground/90"
              >
                {b.text}
              </pre>
            );
          case "table":
            return (
              <div key={key} className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full border-collapse text-left text-[12.5px]">
                  <thead className="bg-surface">
                    <tr>
                      {b.head.map((h, j) => (
                        <th key={j} className="border-b border-border px-3 py-2 font-medium text-foreground">
                          {renderInline(h, `${key}-h${j}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, r) => (
                      <tr key={r} className="border-b border-border last:border-0">
                        {row.map((c, j) => (
                          <td key={j} className="px-3 py-2 align-top">
                            {renderInline(c, `${key}-${r}-${j}`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "list": {
            const Tag = b.ordered ? "ol" : "ul";
            return (
              <Tag
                key={key}
                className={`space-y-1.5 pl-5 marker:text-muted ${b.ordered ? "list-decimal" : "list-disc"}`}
              >
                {b.items.map((item, j) => (
                  <li key={j} className="pl-0.5">
                    {renderInline(item.text, `${key}-${j}`)}
                    {item.children.length > 0 && (
                      <ul className="mt-1 list-[circle] space-y-1 pl-5">
                        {item.children.map((c, k) => (
                          <li key={k}>{renderInline(c, `${key}-${j}-${k}`)}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </Tag>
            );
          }
        }
        return <Fragment key={key} />;
      })}
    </div>
  );
}
