// Motor de plantillas headless. Sin dependencias y agnóstico del proveedor.

// ---------------------------------------------------------------- utilidades

export const diag = (code, message, extra = {}) => ({ code, message, ...extra });

// `@@` escapa una arroba literal para que no se interprete como directiva.
const unescapeAt = (text) => text.replace(/@@/g, "@");

function blockText(block) {
  if (!block) return "";
  if (block.type === "heading" || block.type === "paragraph") {
    return (block.runs ?? []).map((r) => r.text ?? "").join("");
  }
  if (block.type === "code") return block.text ?? "";
  return "";
}

function parseVar(raw) {
  const i = raw.indexOf(":");
  if (i < 0) return { path: raw.trim() };
  const path = raw.slice(0, i).trim();
  const rest = raw.slice(i + 1).trim();
  const fmt = rest.match(/^format\s+(.+)$/i);
  if (fmt) return { path, format: fmt[1].trim() };
  return { path, def: rest.replace(/\\:/g, ":").trim() };
}

function mergeMarks(base = [], extra = []) {
  const out = [...base];
  for (const m of extra) if (!out.some((x) => x.type === m.type)) out.push(m);
  return out;
}

const INLINE_PATTERNS = [
  { re: /^\*\*\*([\s\S]+?)\*\*\*/, marks: [{ type: "bold" }, { type: "italic" }] },
  { re: /^\*\*([\s\S]+?)\*\*/, marks: [{ type: "bold" }] },
  { re: /^\*([^*\n]+)\*/, marks: [{ type: "italic" }] },
  { re: /^(?<![A-Za-z0-9])_([^_\n]+)_(?![A-Za-z0-9])/, marks: [{ type: "italic" }] },
  { re: /^~~([\s\S]+?)~~/, marks: [{ type: "strike" }] },
  { re: /^`([^`\n]+)`/, marks: [{ type: "code" }], raw: true },
  { re: /^<u>([\s\S]+?)<\/u>/, marks: [{ type: "underline" }] },
  { re: /^\[([^\]]+)\]\(([^)\s]+)\)/, link: true },
];

// Interpreta el subconjunto inline que usan los valores de datos:
// **negrita**, *itálica*, ~~tachado~~, `código`, [link](url), <u>subrayado</u>.
function mdRuns(text, baseMarks = [], meta) {
  if (!text) return [];
  const out = [];
  const push = (t, marks) => {
    if (!t) return;
    const run = { text: t, marks: mergeMarks(baseMarks, marks) };
    if (meta) run.meta = meta;
    out.push(run);
  };
  const parse = (src, marks) => {
    let buf = "";
    let i = 0;
    const flush = () => {
      if (buf) {
        push(buf, marks);
        buf = "";
      }
    };
    while (i < src.length) {
      if (src[i] === "\\" && i + 1 < src.length) {
        buf += src[i + 1];
        i += 2;
        continue;
      }
      const rest = src.slice(i);
      let matched = false;
      for (const p of INLINE_PATTERNS) {
        const m = p.re.exec(rest);
        if (!m) continue;
        flush();
        if (p.link) push(m[1], [...marks, { type: "link", href: m[2] }]);
        else if (p.raw) push(m[1], [...marks, ...p.marks]);
        else parse(m[1], [...marks, ...p.marks]);
        i += m[0].length;
        matched = true;
        break;
      }
      if (matched) continue;
      buf += src[i];
      i++;
    }
    flush();
  };
  parse(text, []);
  return mergeRuns(out);
}

function sliceRuns(runs, a, b) {
  let pos = 0;
  const out = [];
  for (const r of runs ?? []) {
    const text = r.text ?? "";
    const start = pos;
    const end = pos + text.length;
    pos = end;
    const from = Math.max(a, start);
    const to = Math.min(b, end);
    if (to > from) out.push({ ...r, text: text.slice(from - start, to - start), marks: r.marks ?? [] });
  }
  return out;
}

function runAt(runs, idx) {
  let pos = 0;
  for (const r of runs ?? []) {
    const len = (r.text ?? "").length;
    if (idx >= pos && idx < pos + len) return r;
    pos += len;
  }
  return null;
}

function mergeRuns(runs) {
  const out = [];
  for (const r of runs) {
    if (!r.text) continue;
    const last = out[out.length - 1];
    const sameMarks = last && JSON.stringify(last.marks ?? []) === JSON.stringify(r.marks ?? []);
    const sameMeta = last && JSON.stringify(last.meta ?? null) === JSON.stringify(r.meta ?? null);
    if (last && sameMarks && sameMeta) last.text += r.text;
    else out.push({ ...r, text: r.text, marks: r.marks ?? [] });
  }
  return out;
}

function formatDate(value, pattern) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const p2 = (n) => String(n).padStart(2, "0");
  return pattern
    .replace(/YYYY/g, d.getUTCFullYear())
    .replace(/YY/g, String(d.getUTCFullYear()).slice(-2))
    .replace(/MM/g, p2(d.getUTCMonth() + 1))
    .replace(/DD/g, p2(d.getUTCDate()))
    .replace(/HH/g, p2(d.getUTCHours()))
    .replace(/mm/g, p2(d.getUTCMinutes()));
}

// ---------------------------------------------------------------- parser

export function parseTemplateSet(blocks, diagnostics = []) {
  const templates = {};
  let i = 0;
  while (i < blocks.length) {
    const text = blockText(blocks[i]).trim();
    let id = null;
    let m;
    if ((m = text.match(/^@template\s+(\S+)$/))) id = m[1];
    else if ((m = text.match(/^@start\s+(\S+)$/))) id = m[1];
    if (!id) { i++; continue; }

    const body = [];
    i++;
    while (i < blocks.length) {
      const t = blockText(blocks[i]).trim();
      if (/^@endtemplate\s*$/.test(t)) break;
      if (new RegExp(`^@end\\s+${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`).test(t)) break;
      body.push(blocks[i]);
      i++;
    }
    if (i >= blocks.length) diagnostics.push(diag("UNCLOSED_TEMPLATE", `La plantilla ${id} no tiene cierre`, { templateId: id }));
    i++;
    if (templates[id]) diagnostics.push(diag("DUPLICATE_TEMPLATE", `La plantilla ${id} está duplicada`, { templateId: id }));
    templates[id] = parseNodes(body, id, diagnostics);
  }
  return templates;
}

function parseNodes(blocks, templateId, diagnostics) {
  const out = [];
  let i = 0;
  while (i < blocks.length) {
    const block = blocks[i];
    const text = blockText(block).trim();

    if (/^@foreach\b/.test(text)) {
      const m = text.match(/^@foreach\s+\{\{(.+?)\}\}$/);
      if (m) {
        let depth = 1;
        let j = i + 1;
        while (j < blocks.length) {
          const t = blockText(blocks[j]).trim();
          if (/^@foreach\b/.test(t)) depth++;
          if (/^@endforeach\s*$/.test(t)) { depth--; if (depth === 0) break; }
          j++;
        }
        if (j >= blocks.length) {
          diagnostics.push(diag("UNCLOSED_FOREACH", "Falta @endforeach", { templateId }));
          out.push({ k: "foreach", path: m[1].trim(), body: parseNodes(blocks.slice(i + 1), templateId, diagnostics) });
          break;
        }
        const bodyNodes = parseNodes(blocks.slice(i + 1, j), templateId, diagnostics);
        if (bodyNodes.length === 1 && bodyNodes[0].k === "list") {
          out.push({ k: "listFor", path: m[1].trim(), kind: bodyNodes[0].kind, ...(bodyNodes[0].start ? { start: bodyNodes[0].start } : {}), meta: bodyNodes[0].meta, items: bodyNodes[0].items });
        } else {
          out.push({ k: "foreach", path: m[1].trim(), body: bodyNodes });
        }
        i = j + 1;
        continue;
      }
    }

    if (/^@(if|unless)\b/.test(text)) {
      const m = text.match(/^@(if|unless)\s+\{\{(.+?)\}\}$/);
      if (m) {
        const negate = m[1] === "unless";
        const path = m[2].trim();
        let depth = 1;
        let elseAt = -1;
        let j = i + 1;
        let closed = false;
        while (j < blocks.length) {
          const t = blockText(blocks[j]).trim();
          if (/^@(if|unless)\b/.test(t)) depth++;
          else if (/^@(endif|endunless)\s*$/.test(t)) {
            depth--;
            if (depth === 0) {
              const expected = negate ? "@endunless" : "@endif";
              if (!t.startsWith(expected)) diagnostics.push(diag("MISMATCHED_END", `Se esperaba ${expected}`, { templateId }));
              closed = true;
              break;
            }
          } else if (depth === 1 && /^@else\s*$/.test(t) && elseAt < 0) {
            elseAt = j;
          }
          j++;
        }
        const end = closed ? j : blocks.length;
        const thenEnd = elseAt >= 0 ? elseAt : end;
        const otherwiseStart = elseAt >= 0 ? elseAt + 1 : end;
        const then = parseNodes(blocks.slice(i + 1, thenEnd), templateId, diagnostics);
        const otherwise = elseAt >= 0 ? parseNodes(blocks.slice(otherwiseStart, end), templateId, diagnostics) : [];
        if (!closed) diagnostics.push(diag("UNCLOSED_IF", `Falta ${negate ? "@endunless" : "@endif"}`, { templateId }));
        out.push({ k: "if", path, negate, then, otherwise });
        i = closed ? j + 1 : blocks.length;
        continue;
      }
    }

    if (/^@use\b/.test(text)) {
      const m = text.match(/^@use\s+(\S+)(?:\s+\{\{(.+?)\}\})?$/);
      if (m) {
        out.push({ k: "use", id: m[1], ...(m[2] ? { path: m[2].trim() } : {}) });
        i++;
        continue;
      }
      diagnostics.push(diag("INVALID_USE", `@use inválido: ${text}`, { templateId }));
      i++;
      continue;
    }

    if (block.type === "table") { out.push(parseTable(block, templateId, diagnostics)); i++; continue; }
    if (block.type === "heading" || block.type === "paragraph") { out.push(parseInlineBlock(block, diagnostics)); i++; continue; }
    if (block.type === "list") {
      out.push({
        k: "list",
        kind: block.kind,
        ...(block.start ? { start: block.start } : {}),
        meta: block.meta,
        items: (block.items ?? []).map((it) => ({
          blocks: parseNodes(it.blocks ?? [], templateId, diagnostics),
          ...(it.checked !== undefined ? { checked: it.checked } : {}),
          ...(it.meta ? { meta: it.meta } : {}),
        })),
      });
      i++;
      continue;
    }
    out.push({ k: "static", block });
    i++;
  }
  return out;
}

function parseInlineBlock(block, diagnostics) {
  const runs = block.runs ?? [];
  const text = runs.map((r) => r.text ?? "").join("");
  const res = parseInline(text, runs, 0, text.length, [], diagnostics);
  return {
    k: "inline",
    type: block.type,
    level: block.level,
    style: { align: block.align, borderBottom: block.borderBottom },
    meta: block.meta,
    segments: res.segments,
  };
}

function parseInline(text, runs, start, end, stops, diagnostics) {
  const segments = [];
  let i = start;
  let lit = start;
  const flush = (to) => {
    if (to > lit) segments.push({ k: "text", runs: sliceRuns(runs, lit, to) });
  };
  const boundary = (index) => !/[A-Za-z0-9_]/.test(text[index] ?? "");
  const stopHere = () => stops.find((word) => text.startsWith(word, i) && boundary(i + word.length));

  while (i < end) {
    const stop = stopHere();
    if (stop) {
      flush(i);
      return { segments, next: i + stop.length, stop };
    }
    if (text.startsWith("@@", i)) { i += 2; continue; }
    if (text.startsWith("{{", i)) {
      flush(i);
      const close = text.indexOf("}}", i + 2);
      if (close < 0) { diagnostics.push(diag("UNCLOSED_VARIABLE", "Falta }} en una variable")); lit = i; break; }
      const v = parseVar(text.slice(i + 2, close));
      const at = runAt(runs, i);
      segments.push({ k: "var", ...v, marks: at?.marks ?? [], ...(at?.meta ? { meta: at.meta } : {}) });
      i = close + 2;
      lit = i;
      continue;
    }
    if (text.startsWith("@foreach", i)) {
      const m = /^@foreach\s+\{\{(.+?)\}\}/.exec(text.slice(i, end));
      if (m) {
        flush(i);
        const bodyStart = i + m[0].length;
        const res = parseInline(text, runs, bodyStart, end, ["@endforeach"], diagnostics);
        if (res.stop !== "@endforeach") diagnostics.push(diag("UNCLOSED_FOREACH", "Falta @endforeach en un foreach inline"));
        segments.push({ k: "inlineFor", path: m[1].trim(), body: res.segments });
        i = res.next;
        lit = i;
        continue;
      }
    }
    if (text.startsWith("@if", i) || text.startsWith("@unless", i)) {
      const m = /^@(if|unless)\s+\{\{(.+?)\}\}/.exec(text.slice(i, end));
      if (m) {
        flush(i);
        const bodyStart = i + m[0].length;
        const thenRes = parseInline(text, runs, bodyStart, end, ["@endif", "@endunless"], diagnostics);
        const expected = m[1] === "unless" ? "@endunless" : "@endif";
        if (thenRes.stop === null) diagnostics.push(diag("UNCLOSED_IF", `Falta ${expected} en un condicional inline`));
        else if (thenRes.stop !== expected) diagnostics.push(diag("MISMATCHED_END", `Se esperaba ${expected}`));
        if (/@else\b/.test(text.slice(bodyStart, thenRes.next))) {
          diagnostics.push(diag("INLINE_ELSE", "@else no está permitido en un condicional inline"));
        }
        segments.push({ k: "inlineIf", path: m[2].trim(), negate: m[1] === "unless", then: thenRes.segments, otherwise: [] });
        i = thenRes.next;
        lit = i;
        continue;
      }
    }
    i++;
  }
  flush(end);
  return { segments, next: end, stop: null };
}

function directiveInRow(row, re) {
  for (let c = 0; c < (row.cells ?? []).length; c++) {
    const cell = row.cells[c];
    const blocks = cell.blocks ?? [];
    if (blocks.length !== 1) continue;
    const t = blockText(blocks[0]).trim();
    const m = t.match(re);
    if (m) return { cell: c, match: m };
  }
  return null;
}

function parseTable(block, templateId, diagnostics) {
  const raw = block.rows ?? [];
  const parseRow = (r) => ({
    cells: (r.cells ?? []).map((c) => ({ blocks: parseNodes(c.blocks ?? [], templateId, diagnostics), ...(c.meta ? { meta: c.meta } : {}) })),
    ...(r.meta ? { meta: r.meta } : {}),
  });

  const out = [];
  let i = 0;
  while (i < raw.length) {
    const start = directiveInRow(raw[i], /^@foreach\s+\{\{(.+?)\}\}$/);
    if (start) {
      let j = i + 1;
      while (j < raw.length && !directiveInRow(raw[j], /^@endforeach\s*$/)) j++;
      if (j < raw.length) {
        const templateRow = {
          ...(raw[i].meta ? { meta: raw[i].meta } : {}),
          cells: raw[i].cells.map((c, idx) => (idx === start.cell ? { blocks: (c.blocks ?? []).slice(1), ...(c.meta ? { meta: c.meta } : {}) } : c)),
        };
        out.push({
          k: "rowGroup",
          path: start.match[1].trim(),
          rows: [parseRow(templateRow), ...raw.slice(i + 1, j).map(parseRow)],
        });
        i = j + 1;
        continue;
      }
      diagnostics.push(diag("ROW_LOOP_UNCLOSED", "Falta la fila con @endforeach", { templateId }));
    }
    out.push({ k: "row", row: parseRow(raw[i]) });
    i++;
  }
  const table = { k: "table", columns: block.columns, rows: out };
  if (block.widthsPt) table.widthsPt = block.widthsPt;
  if (block.meta) table.meta = block.meta;
  return table;
}

// ---------------------------------------------------------------- render

function getPath(data, path) {
  if (data == null) return undefined;
  let cur = data;
  for (const part of path.split(".")) {
    if (cur == null) return undefined;
    if (Array.isArray(cur) && /^\d+$/.test(part)) cur = cur[Number(part)];
    else cur = cur[part];
  }
  return cur;
}

function resolve(scope, path) {
  if (path === "this" || path === "@this") return scope.data;
  if (path.startsWith("@this.")) return getPath(scope.data, path.slice("@this.".length));
  if (path === "@document") return scope.document;
  if (path.startsWith("@document.")) return getPath(scope.document, path.slice("@document.".length));
  if (path === "@index") return scope.index;
  if (path === "@number") return scope.number;
  let s = scope;
  while (s) {
    const v = getPath(s.data, path);
    if (v !== undefined) return v;
    s = s.parent;
  }
  return undefined;
}

// Truthiness del lenguaje de plantillas: vacío/cero/false/null no cuentan.
function isTruthy(value) {
  if (value === false || value === null || value === undefined) return false;
  if (typeof value === "number" && (value === 0 || Number.isNaN(value))) return false;
  if (value === "") return false;
  if (Array.isArray(value) && value.length === 0) return false;
  return true;
}

// ---------------------------------------------------------------- normalización

// Mayúscula inicial y sin puntos repetidos al final del párrafo.
function normalizeBlocks(blocks) {
  for (const b of blocks) {
    if (b.type === "heading" || b.type === "paragraph") normalizeRuns(b.runs);
    else if (b.type === "list") for (const it of b.items ?? []) normalizeBlocks(it.blocks ?? []);
    else if (b.type === "table") for (const row of b.rows ?? []) for (const cell of row.cells ?? []) normalizeBlocks(cell.blocks ?? []);
  }
}

function normalizeRuns(runs = []) {
  capitalizeFirstLetter(runs);
  tidyTrailingPeriods(runs);
}

function capitalizeFirstLetter(runs) {
  for (const run of runs) {
    const text = run.text ?? "";
    const idx = text.search(/\S/);
    if (idx < 0) continue;
    const ch = text[idx];
    const up = ch.toLocaleUpperCase("es");
    if (up !== ch) run.text = text.slice(0, idx) + up + text.slice(idx + 1);
    return;
  }
}

function tidyTrailingPeriods(runs) {
  const last = [...runs].reverse().find((r) => (r.text ?? "").trim());
  if (!last) return;
  let text = last.text ?? "";
  if (text.endsWith(".")) {
    const end = text.length - 1;
    let start = end;
    while (start > 0 && /\s/.test(text[start - 1])) start--;
    if (start < end) text = text.slice(0, start) + ".";
  }
  last.text = text.replace(/\.{2,}$/, (m) => (m.length === 3 ? m : "."));
}

export function renderTemplate(templateId, data, templates, options = {}) {
  const diagnostics = [];
  const set = templates ?? {};
  const ctx = { templates: set, diagnostics, stack: [templateId], maxDepth: options.maxDepth ?? 20 };
  if (!set[templateId]) {
    diagnostics.push(diag("TEMPLATE_NOT_FOUND", `No existe la plantilla ${templateId}`, { templateId }));
    return { blocks: [], diagnostics };
  }
  const blocks = renderNodes(set[templateId], { data, parent: null, index: null, number: null, document: data }, templateId, ctx);
  normalizeBlocks(blocks);
  while (blocks.length) {
    const last = blocks[blocks.length - 1];
    const empty = last.type === "paragraph" && !last.borderBottom && (last.runs ?? []).every((r) => !r.text.trim());
    if (!empty) break;
    blocks.pop();
  }
  return { blocks, diagnostics };
}

function renderNodes(nodes, scope, templateId, ctx) {
  const out = [];
  for (const node of nodes) {
    if (node.k === "static") { out.push(node.block); continue; }
    if (node.k === "inline") {
      const runs = renderSegments(node.segments, scope, templateId, ctx);
      const block = { type: node.type, runs };
      if (node.type === "heading") block.level = node.level;
      if (node.style?.align) block.align = node.style.align;
      if (node.style?.borderBottom) block.borderBottom = true;
      if (node.meta) block.meta = node.meta;
      out.push(block);
      continue;
    }
    if (node.k === "if") {
      const truthy = isTruthy(resolve(scope, node.path));
      const branch = node.negate ? !truthy : truthy;
      out.push(...renderNodes(branch ? node.then : node.otherwise, scope, templateId, ctx));
      continue;
    }
    if (node.k === "foreach") {
      const list = resolve(scope, node.path);
      if (!Array.isArray(list)) {
        ctx.diagnostics.push(diag("FOREACH_NOT_ARRAY", `La ruta ${node.path} no es un arreglo`, { templateId, path: node.path }));
        continue;
      }
      list.forEach((item, i) => {
        out.push(...renderNodes(node.body, { data: item, parent: scope, index: i, number: i + 1, document: scope.document }, templateId, ctx));
      });
      continue;
    }
    if (node.k === "use") {
      const value = node.path ? resolve(scope, node.path) : scope.data;
      if (!ctx.templates[node.id]) {
        ctx.diagnostics.push(diag("TEMPLATE_NOT_FOUND", `No existe la plantilla ${node.id}`, { templateId: node.id }));
        continue;
      }
      if (ctx.stack.includes(node.id) || ctx.stack.length >= ctx.maxDepth) {
        ctx.diagnostics.push(diag("RECURSION_LIMIT", `Recursión en ${node.id}`, { templateId: node.id }));
        continue;
      }
      ctx.stack.push(node.id);
      out.push(...renderNodes(ctx.templates[node.id], { data: value, parent: null, index: null, number: null, document: value }, node.id, ctx));
      ctx.stack.pop();
      continue;
    }
    if (node.k === "listFor") {
      const list = resolve(scope, node.path);
      if (!Array.isArray(list)) {
        ctx.diagnostics.push(diag("FOREACH_NOT_ARRAY", `La ruta ${node.path} no es un arreglo`, { templateId, path: node.path }));
        continue;
      }
      const items = [];
      list.forEach((item, i) => {
        const child = { data: item, parent: scope, index: i, number: i + 1, document: scope.document };
        for (const it of node.items) items.push({ ...it, blocks: renderNodes(it.blocks, child, templateId, ctx) });
      });
      out.push({ type: "list", kind: node.kind, ...(node.start ? { start: node.start } : {}), ...(node.meta ? { meta: node.meta } : {}), items });
      continue;
    }
    if (node.k === "list") {
      out.push({
        type: "list",
        kind: node.kind,
        ...(node.start ? { start: node.start } : {}),
        ...(node.meta ? { meta: node.meta } : {}),
        items: node.items.map((item) => ({ ...item, blocks: renderNodes(item.blocks, scope, templateId, ctx) })),
      });
      continue;
    }
    if (node.k === "table") {
      const rows = [];
      for (const r of node.rows) {
        if (r.k === "row") {
          rows.push({ cells: r.row.cells.map((c) => ({ blocks: renderNodes(c.blocks, scope, templateId, ctx), ...(c.meta ? { meta: c.meta } : {}) })), ...(r.row.meta ? { meta: r.row.meta } : {}) });
        } else {
          const list = resolve(scope, r.path);
          if (!Array.isArray(list)) {
            ctx.diagnostics.push(diag("FOREACH_NOT_ARRAY", `La ruta ${r.path} no es un arreglo`, { templateId, path: r.path }));
            continue;
          }
          list.forEach((item, i) => {
            const child = { data: item, parent: scope, index: i, number: i + 1, document: scope.document };
            for (const row of r.rows) {
              rows.push({ cells: row.cells.map((c) => ({ blocks: renderNodes(c.blocks, child, templateId, ctx), ...(c.meta ? { meta: c.meta } : {}) })), ...(row.meta ? { meta: row.meta } : {}) });
            }
          });
        }
      }
      const table = { type: "table", columns: node.columns, rows };
      if (node.widthsPt) table.widthsPt = node.widthsPt;
      if (node.meta) table.meta = node.meta;
      out.push(table);
      continue;
    }
  }
  return out;
}

function renderSegments(segments, scope, templateId, ctx) {
  const runs = [];
  for (const seg of segments) {
    if (seg.k === "text") { runs.push(...seg.runs.map((r) => ({ ...r, text: unescapeAt(r.text ?? "") }))); continue; }
    if (seg.k === "var") {
      const value = resolve(scope, seg.path);
      let text;
      if (value === undefined || value === null || value === "") {
        if (seg.format) {
          ctx.diagnostics.push(diag("MISSING_PATH", `Falta ${seg.path}`, { templateId, path: seg.path }));
          text = "";
        } else if (seg.def !== undefined) {
          ctx.diagnostics.push(diag("MISSING_PATH", `Falta ${seg.path}; se usó el default`, { templateId, path: seg.path, defaultUsed: seg.def }));
          text = unescapeAt(seg.def);
        } else {
          ctx.diagnostics.push(diag("MISSING_PATH", `Falta ${seg.path}`, { templateId, path: seg.path }));
          text = "";
        }
      } else if (seg.format) {
        text = formatDate(value, seg.format);
      } else {
        text = String(value);
      }
      runs.push(...mdRuns(text, seg.marks ?? [], seg.meta));
      continue;
    }
    if (seg.k === "inlineIf") {
      const truthy = isTruthy(resolve(scope, seg.path));
      const branch = seg.negate ? !truthy : truthy;
      runs.push(...renderSegments(branch ? seg.then : seg.otherwise, scope, templateId, ctx));
      continue;
    }
    if (seg.k === "inlineFor") {
      const list = resolve(scope, seg.path);
      if (!Array.isArray(list)) {
        ctx.diagnostics.push(diag("FOREACH_NOT_ARRAY", `La ruta ${seg.path} no es un arreglo`, { templateId, path: seg.path }));
        continue;
      }
      list.forEach((item, i) => {
        runs.push(...renderSegments(seg.body, { data: item, parent: scope, index: i, number: i + 1, document: scope.document }, templateId, ctx));
      });
    }
  }
  return mergeRuns(runs);
}
