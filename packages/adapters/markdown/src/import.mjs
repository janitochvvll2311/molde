// Adaptador de importación Markdown: texto -> bloques del IR.
//
// Soporta el subconjunto que usan las plantillas: headings, párrafos con saltos
// suaves, listas (checkbox/bullet/ordered), tablas GFM, reglas, inline
// (**negrita**, *itálica*, ~~tachado~~, `código`, links, <u>) y escapes.
// Las directivas (@template, @foreach, @use) y los placeholders {{…}} se dejan
// como texto para que los procese el core.

const MARKS = {
  bold: { type: "bold" },
  italic: { type: "italic" },
  strike: { type: "strike" },
  code: { type: "code" },
  underline: { type: "underline" },
};

const escapeChar = (ch) => ch;

function mergeAdjacent(runs) {
  const out = [];
  for (const r of runs) {
    if (!r.text) continue;
    const last = out[out.length - 1];
    if (last && JSON.stringify(last.marks) === JSON.stringify(r.marks)) last.text += r.text;
    else out.push({ text: r.text, marks: r.marks ?? [] });
  }
  return out;
}

function parseInline(text) {
  const runs = [];
  let buf = "";
  const flush = () => {
    if (buf) { runs.push({ text: buf, marks: [] }); buf = ""; }
  };
  const push = (value, marks) => {
    if (!value) return;
    flush();
    runs.push({ text: value, marks });
  };

  const patterns = [
    { re: /^\*\*\*([\s\S]+?)\*\*\*/, marks: [MARKS.bold, MARKS.italic] },
    { re: /^\*\*([\s\S]+?)\*\*/, marks: [MARKS.bold] },
    { re: /^\*([^*\n]+)\*/, marks: [MARKS.italic] },
    { re: /^(?<![A-Za-z0-9])_([^_\n]+)_(?![A-Za-z0-9])/, marks: [MARKS.italic] },
    { re: /^~~([\s\S]+?)~~/, marks: [MARKS.strike] },
    { re: /^`([^`\n]+)`/, marks: [MARKS.code] },
    { re: /^<u>([\s\S]+?)<\/u>/, marks: [MARKS.underline] },
    { re: /^\[([^\]]+)\]\(([^)\s]+)\)/, link: true },
  ];

  let i = 0;
  while (i < text.length) {
    if (text[i] === "\\" && i + 1 < text.length) {
      buf += escapeChar(text[i + 1]);
      i += 2;
      continue;
    }
    const rest = text.slice(i);
    let matched = false;
    for (const p of patterns) {
      const m = p.re.exec(rest);
      if (!m) continue;
      if (p.link) {
        push(m[1], [{ type: "link", href: m[2] }]);
      } else if (p.marks.includes(MARKS.code)) {
        push(m[1], p.marks);
      } else {
        // El contenido enfatizado puede llevar escapes u otras marcas.
        const inner = parseInline(m[1]);
        flush();
        for (const ir of inner) {
          const marks = [...p.marks];
          for (const mk of ir.marks) if (!marks.some((x) => x.type === mk.type)) marks.push(mk);
          runs.push({ text: ir.text, marks });
        }
      }
      i += m[0].length;
      matched = true;
      break;
    }
    if (matched) continue;
    buf += text[i];
    i++;
  }
  flush();
  return mergeAdjacent(runs);
}

function isRule(line) {
  return /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line);
}

function headingLevel(line) {
  const m = line.match(/^(#{1,6})\s+(.*)$/);
  return m ? { level: m[1].length, text: m[2].replace(/\s+$/, "") } : null;
}

function isListMarker(line) {
  return /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.test(line);
}

function listMarker(line) {
  const m = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
  if (!m) return null;
  const ordered = /\d/.test(m[2]);
  return { indent: m[1].length, ordered, number: ordered ? Number.parseInt(m[2], 10) : undefined, text: m[3] };
}

function isTableSeparator(line) {
  const cells = splitRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.trim()));
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  const cells = [];
  let buf = "";
  let esc = false;
  for (const ch of s) {
    if (esc) { buf += "\\" + ch; esc = false; continue; }
    if (ch === "\\") { esc = true; continue; }
    if (ch === "|") { cells.push(buf.trim()); buf = ""; continue; }
    buf += ch;
  }
  if (esc) buf += "\\";
  cells.push(buf.trim());
  return cells;
}

function alignOf(cell) {
  const c = cell.trim();
  const left = c.startsWith(":");
  const right = c.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  if (left) return "left";
  return null;
}

// Une líneas de un párrafo: dos espacios (o "\") al final => salto suave.
function joinLines(lines) {
  let out = "";
  lines.forEach((line, idx) => {
    const hard = / {2,}$/.test(line) || /\\$/.test(line);
    if (hard) out += line.replace(/ {2,}$/, "").replace(/\\$/, "") + "\u000b";
    else out += line;
    if (!hard && idx < lines.length - 1) out += " ";
  });
  return out;
}

const TEMPLATE_DIRECTIVE = /^@(template|endtemplate|start|end|foreach|endforeach|if|else|endif|unless|endunless|use)\b/;

function isTemplateDirective(line) {
  return TEMPLATE_DIRECTIVE.test(line.trim());
}

function startsBlock(line) {
  return (
    /^\s*$/.test(line) ||
    !!headingLevel(line) ||
    isRule(line) ||
    isListMarker(line) ||
    /^```/.test(line) ||
    isTemplateDirective(line)
  );
}

function paragraphRuns(text) {
  return parseInline(text.replace(/<br\s*\/?>/gi, "\u000b"));
}

export function importMarkdown(source) {
  const diagnostics = [];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const h = headingLevel(line);
    if (h) { blocks.push({ type: "heading", level: h.level, runs: paragraphRuns(h.text) }); i++; continue; }

    if (isRule(line)) { blocks.push({ type: "rule" }); i++; continue; }

    if (/^```/.test(line)) {
      const lang = line.replace(/^```/, "").trim();
      i++;
      const body = [];
      while (i < lines.length && !/^```/.test(lines[i])) { body.push(lines[i]); i++; }
      if (i < lines.length) i++;
      diagnostics.push({ code: "CODE_BLOCK_AS_TEXT", message: `Bloque de código${lang ? ` (${lang})` : ""} importado como texto plano` });
      blocks.push({ type: "paragraph", runs: [{ text: body.join("\n"), marks: [] }] });
      continue;
    }

    if (isTemplateDirective(line)) {
      blocks.push({ type: "paragraph", runs: paragraphRuns(line.trim()) });
      i++;
      continue;
    }

    const separator = lines[i + 1] ?? "";
    const headerCells = splitRow(line);
    const separatorCells = splitRow(separator);
    const tableShape =
      (line.includes("|") || separator.includes("|")) &&
      headerCells.length === separatorCells.length &&
      isTableSeparator(separator);
    if (tableShape) {
      const header = headerCells;
      const sep = separatorCells;
      const align = sep.map(alignOf);
      i += 2;
      const rows = [{ cells: header.map((c) => ({ blocks: [{ type: "paragraph", runs: paragraphRuns(c) }] })) }];
      while (i < lines.length && lines[i].includes("|") && !startsBlock(lines[i])) {
        const cells = splitRow(lines[i]);
        while (cells.length < header.length) cells.push("");
        rows.push({ cells: cells.slice(0, header.length).map((c) => ({ blocks: [{ type: "paragraph", runs: paragraphRuns(c) }] })) });
        i++;
      }
      const table = { type: "table", columns: header.length, rows };
      if (align.some(Boolean)) table.meta = { md: { align } };
      blocks.push(table);
      continue;
    }

    if (isListMarker(line)) {
      const parsed = parseList(lines, i, diagnostics);
      blocks.push(parsed.block);
      i = parsed.next;
      continue;
    }

    const para = [];
    while (i < lines.length && !startsBlock(lines[i])) { para.push(lines[i].replace(/\s+$/, (m) => (m.length >= 2 ? m : ""))); i++; }
    if (!para.length) { i++; continue; }
    blocks.push({ type: "paragraph", runs: paragraphRuns(joinLines(para)) });
  }

  return { blocks, diagnostics };
}

function parseList(lines, start, diagnostics) {
  const first = listMarker(lines[start]);
  const indent = first.indent;
  const startNumber = first.ordered ? first.number : undefined;
  let kind = first.ordered ? "ordered" : "bullet";
  const items = [];
  let i = start;

  const flush = (bodyLines, checked, extra) => {
    items.push(makeItem(bodyLines, checked, extra));
  };

  while (i < lines.length) {
    const marker = listMarker(lines[i]);
    if (!marker || marker.indent !== indent) break;

    let content = marker.text;
    let checked;
    const task = content.match(/^\[([ xX])\]\s+(.*)$/);
    if (task) {
      kind = "checkbox";
      checked = task[1].toLowerCase() === "x";
      content = task[2];
    }

    const bodyLines = [content];
    const extra = [];
    i++;

    while (i < lines.length) {
      const next = lines[i];
      if (!next.trim()) {
        let j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        const after = j < lines.length ? listMarker(lines[j]) : null;
        if (after && after.indent === indent && after.ordered === first.ordered) { i = j; break; }
        i = j;
        flush(bodyLines, checked, extra);
        return { block: makeList(kind, items, indent, startNumber), next: i };
      }
      const nested = listMarker(next);
      if (nested && nested.indent > indent) {
        const sub = parseList(lines, i, diagnostics);
        extra.push(sub.block);
        i = sub.next;
        continue;
      }
      if (nested) break;
      if (next.search(/\S/) < indent + 2) break;
      bodyLines.push(next.trim());
      i++;
    }

    flush(bodyLines, checked, extra);
    if (i < lines.length) {
      const m2 = listMarker(lines[i]);
      if (!m2 || m2.indent !== indent || m2.ordered !== first.ordered) break;
    }
  }

  return { block: makeList(kind, items, indent, startNumber), next: i };
}

function makeItem(bodyLines, checked, extraBlocks) {
  const item = { blocks: [{ type: "paragraph", runs: paragraphRuns(joinLines(bodyLines)) }, ...extraBlocks] };
  if (checked !== undefined) item.checked = checked;
  return item;
}

function makeList(kind, items, indent, start) {
  return {
    type: "list",
    kind,
    ...(kind === "ordered" && start !== undefined && start !== 1 ? { start } : {}),
    ...(indent ? { meta: { md: { indent } } } : {}),
    items,
  };
}
