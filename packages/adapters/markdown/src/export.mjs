// Adaptador de exportación Markdown: bloques del IR -> texto Markdown.
// Las marcas que Markdown no puede representar (color, tamaño, fuente) se omiten.

const escapeMd = (text, inTable) => {
  let out = text.replace(/\\/g, "\\\\").replace(/([*_`\[\]])/g, "\\$1");
  if (inTable) out = out.replace(/\|/g, "\\|");
  return out;
};

const escapeLineStart = (text) => text.replace(/^(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s)/, "\\$1");

function wrap(text, mark) {
  if (!text) return text;
  const core = text.trim();
  if (!core) return text;
  const start = text.indexOf(core);
  return `${text.slice(0, start)}${mark(core)}${text.slice(start + core.length)}`;
}

function inline(runs, opts = {}) {
  const inTable = !!opts.inTable;
  let out = "";
  for (const r of runs ?? []) {
    const marks = r.marks ?? [];
    const has = (t) => marks.some((m) => m.type === t);
    const link = marks.find((m) => m.type === "link");
    let text = (r.text ?? "").replace(/\u000b/g, inTable ? "<br>" : "  \n");
    if (has("code")) text = "`" + text + "`";
    else text = escapeMd(text, inTable);
    if (has("underline")) text = wrap(text, (t) => `<u>${t}</u>`);
    if (has("strike")) text = wrap(text, (t) => `~~${t}~~`);
    if (has("italic")) text = wrap(text, (t) => `*${t}*`);
    if (has("bold")) text = wrap(text, (t) => `**${t}**`);
    if (link?.href) text = `[${text}](${link.href})`;
    out += text;
  }
  return out;
}

function renderList(block, depth) {
  const indent = "  ".repeat(depth);
  const lines = [];
  const start = block.start ?? 1;
  (block.items ?? []).forEach((item, idx) => {
    const marker = block.kind === "checkbox" ? `- [${item.checked ? "x" : " "}]` : block.kind === "ordered" ? `${start + idx}.` : "-";
    const pad = " ".repeat(marker.length + 1);
    let first = true;
    for (const b of item.blocks ?? []) {
      if (b.type === "list") {
        lines.push(renderList(b, depth + 1));
        first = false;
        continue;
      }
      const text = b.type === "heading" ? `${"#".repeat(b.level)} ${inline(b.runs ?? [])}` : inline(b.runs ?? []);
      const chunk = text
        .split("\n")
        .map((l, i) => (i === 0 ? (first ? `${indent}${marker} ${l}` : `${indent}${pad}${l}`) : `${indent}${pad}${l.trimStart()}`))
        .join("\n");
      lines.push(chunk);
      first = false;
    }
    if (first) lines.push(`${indent}${marker} `);
  });
  return lines.join("\n");
}

function renderTable(block) {
  const rowsData = block.rows ?? [];
  if (!rowsData.length) return "";
  const cols = block.columns ?? rowsData[0]?.cells?.length ?? 0;
  const align = block.meta?.md?.align ?? [];
  const sep = Array.from({ length: cols }, (_, i) => {
    const a = align[i];
    if (a === "center") return ":---:";
    if (a === "right") return "---:";
    if (a === "left") return ":---";
    return "---";
  });
  const line = (cells) => `| ${cells.join(" | ")} |`;
  const rows = rowsData.map((r) => r.cells.map((c) => {
    const text = (c.blocks ?? []).map((b) => inline(b.runs ?? [], { inTable: true })).join(" ");
    return text.replace(/\n/g, "<br>");
  }));
  const out = [];
  out.push(line(rows[0] ?? []));
  out.push(line(sep));
  for (const r of rows.slice(1)) out.push(line(r));
  return out.join("\n");
}

function renderBlock(block) {
  if (block.type === "heading") return `${"#".repeat(block.level)} ${inline(block.runs ?? [])}`;
  if (block.type === "paragraph") return escapeLineStart(inline(block.runs ?? []));
  if (block.type === "list") return renderList(block, 0);
  if (block.type === "table") return renderTable(block);
  if (block.type === "rule") return "---";
  return "";
}

export function exportMarkdown(blocks) {
  const diagnostics = [];
  const parts = [];
  for (const block of blocks) {
    if (!["heading", "paragraph", "list", "table", "rule"].includes(block.type)) {
      diagnostics.push({ code: "MD_BLOCK_UNSUPPORTED", message: `Bloque ${block.type} omitido en Markdown` });
      continue;
    }
    const out = renderBlock(block);
    if (out !== "") parts.push(out);
  }
  const markdown = parts.join("\n\n").replace(/\n{3,}/g, "\n\n") + "\n";
  return { markdown, diagnostics };
}
