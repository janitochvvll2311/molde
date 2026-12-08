import { findTab } from "./find-tab.mjs";

// Adaptador de escritura Google Docs: IR -> requests de Docs.
//
// No conoce el transporte: recibe una `session` con la forma
//   { getDoc(): Doc, batchUpdate(requests): Promise }
// El paquete de herramientas (p. ej. google-workspace) provee la implementación
// concreta sobre el CLI `gws`, y puede aplicar throttling en `batchUpdate`.

const border = {
  color: { color: { rgbColor: {} } },
  width: { magnitude: 1, unit: "PT" },
  padding: { magnitude: 1, unit: "PT" },
  dashStyle: "SOLID",
};

// Campos que el API acepta escribir. El resto (headingId, contadores, etc.) se ignora.
const PARAGRAPH_KEYS = [
  "namedStyleType",
  "alignment",
  "lineSpacing",
  "direction",
  "spacingMode",
  "spaceAbove",
  "spaceBelow",
  "borderBetween",
  "borderTop",
  "borderBottom",
  "borderLeft",
  "borderRight",
  "indentFirstLine",
  "indentStart",
  "indentEnd",
  "tabStops",
  "keepLinesTogether",
  "keepWithNext",
  "avoidWidowAndOrphan",
  "shading",
  "pageBreakBefore",
];

const TEXT_KEYS = [
  "bold",
  "italic",
  "underline",
  "strikethrough",
  "smallCaps",
  "baselineOffset",
  "fontSize",
  "foregroundColor",
  "backgroundColor",
  "link",
  "weightedFontFamily",
];

const CELL_KEYS = [
  "backgroundColor",
  "contentAlignment",
  "paddingTop",
  "paddingBottom",
  "paddingLeft",
  "paddingRight",
  "borderTop",
  "borderBottom",
  "borderLeft",
  "borderRight",
];

// tableHeader es de solo lectura en el API: no se puede volver a escribir.
const ROW_KEYS = ["minRowHeight"];

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  return {
    red: parseInt(h.slice(0, 2), 16) / 255,
    green: parseInt(h.slice(2, 4), 16) / 255,
    blue: parseInt(h.slice(4, 6), 16) / 255,
  };
}

const isEmpty = (v) => v == null || (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0);

function pick(raw, keys) {
  const out = {};
  for (const k of keys) {
    if (raw?.[k] !== undefined && !isEmpty(raw[k])) out[k] = raw[k];
  }
  return out;
}

function runStyle(run) {
  const raw = run.meta?.docs?.effectiveTextStyle ?? run.meta?.docs?.textStyle;
  const style = pick(raw, TEXT_KEYS);
  const fields = new Set(Object.keys(style));
  // Las marcas (del template o del Markdown de los datos) mandan sobre el estilo
  // con nombre, que puede traer bold:false / italic:false explícitos.
  for (const m of run.marks ?? []) {
    if (m.type === "bold") { style.bold = true; fields.add("bold"); }
    if (m.type === "italic") { style.italic = true; fields.add("italic"); }
    if (m.type === "underline") { style.underline = true; fields.add("underline"); }
    if (m.type === "strike") { style.strikethrough = true; fields.add("strikethrough"); }
    if (m.type === "link") {
      style.link = { url: m.href };
      fields.add("link");
      // Deja que Docs aplique su estilo de enlace (azul + subrayado).
      delete style.underline;
      delete style.foregroundColor;
      fields.delete("underline");
      fields.delete("foregroundColor");
      fields.add("link");
    }
    if (m.type === "color") { style.foregroundColor = { color: { rgbColor: hexToRgb(m.value) } }; fields.add("foregroundColor"); }
    if (m.type === "fontSize") { style.fontSize = { magnitude: m.pt, unit: "PT" }; fields.add("fontSize"); }
  }
  return { textStyle: style, fields: [...fields].join(",") };
}

function paragraphStyle(block, extra = {}) {
  const raw = block.meta?.docs?.effectiveParagraphStyle ?? block.meta?.docs?.paragraphStyle;
  const style = pick(raw, PARAGRAPH_KEYS);
  Object.assign(style, extra);
  return { paragraphStyle: style, fields: Object.keys(style).join(",") };
}

function paragraphExtra(block) {
  const base = block.meta?.docs?.effectiveParagraphStyle ?? block.meta?.docs?.paragraphStyle ?? {};
  const extra = {};
  if (block.type === "heading") extra.namedStyleType = `HEADING_${block.level}`;
  if (block.align) extra.alignment = block.align.toUpperCase();
  if (block.borderBottom && !base.borderBottom) extra.borderBottom = border;
  return extra;
}

function blockRuns(block) {
  return block.runs ?? [];
}

function listHasText(block) {
  for (const item of block.items ?? []) {
    for (const b of item.blocks ?? []) {
      if (b.type === "list") {
        if (listHasText(b)) return true;
        continue;
      }
      if ((b.runs ?? []).some((r) => (r.text ?? "").trim())) return true;
    }
  }
  return false;
}

export async function writeBlocks(session, tabId, blocks) {
  const log = [];
  const doc = session.getDoc();
  const tab = findTab(doc.tabs, tabId);
  if (!tab) throw new Error(`No encontré la pestaña ${tabId}`);
  let end = tab.documentTab.body.content.at(-1).endIndex;

  const send = async (requests, note) => {
    if (!requests.length) return;
    await session.batchUpdate(requests);
    log.push({ note, requests });
  };

  const pushRuns = (reqs, runs, index) => {
    let pos = index;
    for (const r of runs) {
      const { textStyle, fields } = runStyle(r);
      if (fields) reqs.push({ updateTextStyle: { range: { tabId, startIndex: pos, endIndex: pos + r.text.length }, textStyle, fields } });
      pos += r.text.length;
    }
    return pos;
  };

  const writeText = async (end, block, inCell = false) => {
    const index = end - 1;
    const runs = blockRuns(block);
    const text = runs.map((r) => r.text).join("") + (inCell ? "" : "\n");
    const reqs = [{ insertText: { location: { tabId, index }, text } }];
    // El estilo de párrafo va antes que el de los runs: aplicar namedStyleType
    // después reinicia el formato directo de los runs.
    const { paragraphStyle: ps, fields } = paragraphStyle(block, paragraphExtra(block));
    if (fields) reqs.push({ updateParagraphStyle: { range: { tabId, startIndex: index, endIndex: index + text.length }, paragraphStyle: ps, fields } });
    pushRuns(reqs, runs, index);
    await send(reqs, block.type);
    return end + text.length;
  };

  const writeList = async (end, block) => {
    const start = end - 1;
    let pos = start;
    const inserts = [];
    const paragraphs = [];
    const collect = (item) => {
      for (const b of item.blocks ?? []) {
        if (b.type === "list") {
          for (const nested of b.items ?? []) collect(nested);
          continue;
        }
        paragraphs.push(b);
      }
    };
    for (const item of block.items ?? []) collect(item);

    const styled = [];
    for (const b of paragraphs) {
      const runs = blockRuns(b);
      const text = runs.map((r) => r.text).join("") + "\n";
      inserts.push({ insertText: { location: { tabId, index: pos }, text } });
      styled.push({ block: b, runs, start: pos, end: pos + text.length });
      pos += text.length;
    }
    await send(inserts, "list-items");
    const preset = block.kind === "checkbox" ? "BULLET_CHECKBOX" : block.kind === "ordered" ? "NUMBERED_DECIMAL_ALPHA_ROMAN" : "BULLET_DISC_CIRCLE_SQUARE";
    await send([{ createParagraphBullets: { range: { tabId, startIndex: start, endIndex: pos }, bulletPreset: preset } }], "list-bullets");
    // Primero los estilos de párrafo del template (indentación, etc.) y al final
    // los de los runs, para que los bullets y los named styles no los reinicien.
    const styleReqs = [];
    for (const p of styled) {
      const { paragraphStyle: ps, fields } = paragraphStyle(p.block, paragraphExtra(p.block));
      if (fields) styleReqs.push({ updateParagraphStyle: { range: { tabId, startIndex: p.start, endIndex: p.end }, paragraphStyle: ps, fields } });
    }
    for (const p of styled) pushRuns(styleReqs, p.runs, p.start);
    await send(styleReqs, "list-styles");
    return pos + 1;
  };

  const writeRule = async (end, block) => {
    const index = end - 1;
    const base = block.meta?.docs?.paragraphStyle ?? {};
    const { paragraphStyle: ps, fields } = paragraphStyle(block, { borderBottom: base.borderBottom ?? border });
    await send([
      { insertText: { location: { tabId, index }, text: "\n" } },
      { updateParagraphStyle: { range: { tabId, startIndex: index, endIndex: index + 1 }, paragraphStyle: ps, fields } },
    ], "rule");
    return end + 1;
  };

  const writeTable = async (end, block) => {
    const index = end - 1;
    await send([{ insertTable: { location: { tabId, index }, rows: block.rows.length, columns: block.columns } }], "table");
    const d = session.getDoc();
    const t = findTab(d.tabs, tabId);
    const tableEl = [...t.documentTab.body.content].reverse().find((e) => e.table && e.startIndex >= index);
    if (!tableEl) throw new Error("No encontré la tabla recién creada");
    const cells = [];
    for (const row of tableEl.table.tableRows) for (const c of row.tableCells) cells.push(c);

    for (let ci = cells.length - 1; ci >= 0; ci--) {
      const rowIdx = Math.floor(ci / block.columns);
      const colIdx = ci % block.columns;
      const cellBlocks = block.rows[rowIdx]?.cells?.[colIdx]?.blocks ?? [];
      const paragraphs = cellBlocks.filter((b) => b.type === "paragraph" || b.type === "heading");
      const text = paragraphs.map((b) => blockRuns(b).map((r) => r.text).join("")).join("\n");
      if (!text) continue;
      const start = cells[ci].content[0].startIndex;
      const reqs = [{ insertText: { location: { tabId, index: start }, text } }];
      const runReqs = [];
      let offset = start;
      for (const b of paragraphs) {
        const pStart = offset;
        const len = blockRuns(b).map((r) => r.text).join("").length;
        const { paragraphStyle: ps, fields } = paragraphStyle(b, paragraphExtra(b));
        if (fields) {
          // El API no permite pageBreakBefore en párrafos dentro de tablas.
          const cellFields = fields.split(",").filter((f) => f !== "pageBreakBefore").join(",");
          const cellStyle = { ...ps };
          delete cellStyle.pageBreakBefore;
          if (cellFields) reqs.push({ updateParagraphStyle: { range: { tabId, startIndex: pStart, endIndex: pStart + len + 1 }, paragraphStyle: cellStyle, fields: cellFields } });
        }
        pushRuns(runReqs, blockRuns(b), pStart);
        offset = pStart + len + 1;
      }
      // Los runs van después de los párrafos para que namedStyleType no los reinicie.
      await send(reqs.concat(runReqs), "table-cell");
    }

    const widths = block.widthsPt ?? [130, 330];
    const wreq = [];
    widths.slice(0, block.columns).forEach((w, i) => {
      wreq.push({ updateTableColumnProperties: { tableStartLocation: { tabId, index: tableEl.startIndex }, columnIndices: [i], tableColumnProperties: { widthType: "FIXED_WIDTH", width: { magnitude: w, unit: "PT" } }, fields: "widthType,width" } });
    });
    await send(wreq, "table-widths");

    // Estilos de fila (p. ej. tableHeader) y de celda (padding, bordes, fondo).
    const sreq = [];
    block.rows.forEach((row, rowIdx) => {
      const rowStyle = pick(row.meta?.docs?.tableRowStyle, ROW_KEYS);
      const fields = Object.keys(rowStyle).join(",");
      if (fields) {
        sreq.push({ updateTableRowStyle: { tableStartLocation: { tabId, index: tableEl.startIndex }, rowIndices: [rowIdx], tableRowStyle: rowStyle, fields } });
      }
      row.cells.forEach((cell, colIdx) => {
        const cellStyle = pick(cell.meta?.docs?.tableCellStyle, CELL_KEYS);
        const cfields = Object.keys(cellStyle).join(",");
        if (!cfields) return;
        sreq.push({
          updateTableCellStyle: {
            tableRange: { tableCellLocation: { tableStartLocation: { tabId, index: tableEl.startIndex }, rowIndex: rowIdx, columnIndex: colIdx }, rowSpan: 1, columnSpan: 1 },
            tableCellStyle: cellStyle,
            fields: cfields,
          },
        });
      });
    });
    await send(sreq, "table-cell-styles");

    const d2 = session.getDoc();
    const t2 = findTab(d2.tabs, tabId);
    return t2.documentTab.body.content.at(-1).endIndex;
  };

  for (const block of blocks) {
    if (block.type === "heading" || block.type === "paragraph") end = await writeText(end, block);
    else if (block.type === "list") {
      // Un @foreach vacío no debe crear una lista vacía: el API marcaría el
      // párrafo siguiente como bullet y todo el contenido posterior heredaría
      // el formato de lista.
      if (!listHasText(block)) continue;
      end = await writeList(end, block);
    } else if (block.type === "rule") end = await writeRule(end, block);
    else if (block.type === "table") end = await writeTable(end, block);
    else throw new Error(`Bloque no soportado: ${block.type}`);
  }

  await dropBlankLinesBeforeTables(session, tabId);

  return { blocks: blocks.length, requests: log };
}

// insertTable parte el párrafo en el punto de inserción y deja un párrafo vacío
// antes de la tabla (una línea en blanco que el template no tiene). El API no
// permite borrar ese párrafo, pero sí el salto de línea del párrafo anterior,
// que produce el mismo efecto sin tocar el contenido.
async function dropBlankLinesBeforeTables(session, tabId) {
  const doc = session.getDoc();
  const tab = findTab(doc.tabs, tabId);
  const content = tab.documentTab.body.content;
  const ranges = [];
  for (let i = 2; i < content.length; i++) {
    const el = content[i];
    const blank = content[i - 1];
    const before = content[i - 2];
    if (!el.table || !blank.paragraph || blank.paragraph.bullet) continue;
    const text = (blank.paragraph.elements ?? []).map((e) => e.textRun?.content ?? "").join("").replace(/\n/g, "");
    if (text.trim()) continue;
    if (!before.paragraph || before.paragraph.bullet) continue;
    if (before.endIndex !== blank.startIndex) continue;
    ranges.push({ startIndex: blank.startIndex - 1, endIndex: blank.startIndex });
  }
  if (!ranges.length) return;
  ranges.sort((a, b) => b.startIndex - a.startIndex);
  await session.batchUpdate(ranges.map((range) => ({ deleteContentRange: { range: { tabId, ...range } } })));
}
