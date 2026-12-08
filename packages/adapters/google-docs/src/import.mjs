// Adaptador de importación para Google Docs: documentTab -> bloques del IR.
//
// Además de la semántica (headings, listas, tablas, marcas) se conservan:
//  - `meta.docs.paragraphStyle` / `textStyle`: formato directo del template.
//  - `meta.docs.effectiveParagraphStyle` / `effectiveTextStyle`: formato efectivo
//    (estilo con nombre + formato directo), para que el template tenga prioridad
//    sobre los estilos del documento destino al exportar.
// El core trata `meta` como opaco y la arrastra al render; el exportador la aplica.

const HEADINGS = {
  HEADING_1: 1,
  HEADING_2: 2,
  HEADING_3: 3,
  HEADING_4: 4,
  HEADING_5: 5,
  HEADING_6: 6,
};

function hex2(rgb) {
  const h = (v) => Math.round((v ?? 0) * 255).toString(16).padStart(2, "0");
  return `#${h(rgb.red)}${h(rgb.green)}${h(rgb.blue)}`;
}

function marksOf(style = {}) {
  const marks = [];
  if (style.bold) marks.push({ type: "bold" });
  if (style.italic) marks.push({ type: "italic" });
  if (style.underline) marks.push({ type: "underline" });
  if (style.strikethrough) marks.push({ type: "strike" });
  if (style.link?.url) marks.push({ type: "link", href: style.link.url });
  const rgb = style.foregroundColor?.color?.rgbColor;
  if (rgb && (rgb.red || rgb.green || rgb.blue)) marks.push({ type: "color", value: hex2(rgb) });
  if (style.fontSize?.magnitude) marks.push({ type: "fontSize", pt: style.fontSize.magnitude });
  return marks;
}

function nonEmpty(obj) {
  return obj && Object.keys(obj).length ? obj : null;
}

// headingId lo genera Docs por párrafo y no debe reutilizarse al exportar.
function cleanParagraph(style) {
  const { headingId, ...rest } = style ?? {};
  return nonEmpty(rest);
}

function paragraphMeta(style, named) {
  const direct = cleanParagraph(style);
  const effective = cleanParagraph({ ...(named?.paragraphStyle ?? {}), ...(style ?? {}) });
  const docs = { paragraphStyle: direct, effectiveParagraphStyle: effective };
  return { docs };
}

function textMeta(textStyle, named) {
  const direct = nonEmpty(textStyle);
  const effective = nonEmpty({ ...(named?.textStyle ?? {}), ...(textStyle ?? {}) });
  return { docs: { textStyle: direct, effectiveTextStyle: effective } };
}

function cellMeta(style) {
  const clean = nonEmpty(style);
  return clean ? { docs: { tableCellStyle: clean } } : null;
}

function rowMeta(style) {
  const clean = nonEmpty(style);
  return clean ? { docs: { tableRowStyle: clean } } : null;
}

// El ancho de columna sí está expuesto por el API (tableStyle.tableColumnProperties);
// se lee del documento para no depender de un sidecar y conservar el layout del template.
function tableWidthsOf(table) {
  const widths = (table.tableStyle?.tableColumnProperties ?? []).map((p) => p.width?.magnitude ?? 0);
  return widths.length && widths.some((w) => w > 0) ? widths : null;
}

function runsOf(paragraph, namedStyles) {
  const runs = [];
  const named = namedStyles?.[paragraph.paragraphStyle?.namedStyleType];
  for (const el of paragraph.elements ?? []) {
    const content = el.textRun?.content;
    if (!content) continue;
    const run = el.textRun;
    runs.push({ text: content.replace(/\n$/, ""), marks: marksOf(run.textStyle), meta: textMeta(run.textStyle, named) });
  }
  return runs;
}

function hasBorder(b) {
  return (b?.width?.magnitude ?? 0) > 0;
}

// Google Docs representa una línea horizontal como un elemento `horizontalRule`
// dentro del párrafo (solo lectura en el API). Al exportar se recrea como un
// párrafo vacío con borde inferior, que al reimportar también se reconoce.
function hasHorizontalRule(paragraph) {
  return (paragraph.elements ?? []).some((e) => e.horizontalRule);
}

function paragraphBlock(paragraph, meta) {
  const style = paragraph.paragraphStyle ?? {};
  const level = HEADINGS[style.namedStyleType];
  const named = meta.namedStyles?.[style.namedStyleType];
  const runs = runsOf(paragraph, meta.namedStyles);
  const text = runs.map((r) => r.text).join("");
  const pmeta = paragraphMeta(style, named);
  if (hasHorizontalRule(paragraph) || (!text.trim() && hasBorder(style.borderBottom))) return { type: "rule", meta: pmeta };
  if (level) return { type: "heading", level, runs, meta: pmeta };
  const block = { type: "paragraph", runs, meta: pmeta };
  if (style.alignment) block.align = style.alignment.toLowerCase();
  if (hasBorder(style.borderBottom)) block.borderBottom = true;
  return block;
}

export function importTab(tab, meta = {}) {
  const diagnostics = [];
  // Cada pestaña tiene su propio juego de estilos con nombre: el formato del
  // template debe resolverse contra el de su pestaña, no contra el del documento.
  const tabStyles = tab.documentTab.namedStyles;
  const namedStyles = tabStyles ? namedStyleMap(tabStyles) : meta.namedStyles;
  const ctx = { ...meta, namedStyles };
  const blocks = importBlocks(tab.documentTab.body.content ?? [], ctx, diagnostics);
  return { blocks, diagnostics };
}

function namedStyleMap(namedStyles) {
  const map = {};
  for (const s of namedStyles?.styles ?? []) {
    map[s.namedStyleType] = { paragraphStyle: s.paragraphStyle ?? {}, textStyle: s.textStyle ?? {} };
  }
  return map;
}

function importBlocks(content, meta, diagnostics) {
  const out = [];
  let i = 0;
  while (i < content.length) {
    const el = content[i];
    if (el.paragraph) {
      const para = el.paragraph;
      if (para.bullet) {
        const listId = para.bullet.listId;
        const kind = meta.listKinds?.[listId] ?? "bullet";
        if (!meta.listKinds?.[listId]) {
          diagnostics.push({ code: "LIST_KIND_UNKNOWN", message: `Tipo de lista desconocido para ${listId}; se usó bullet`, listId });
        }
        const items = [];
        while (i < content.length && content[i].paragraph?.bullet) {
          const p = content[i].paragraph;
          const named = meta.namedStyles?.[p.paragraphStyle?.namedStyleType];
          const itemMeta = paragraphMeta(p.paragraphStyle ?? {}, named);
          items.push({ blocks: [{ type: "paragraph", runs: runsOf(p, meta.namedStyles), meta: itemMeta }] });
          i++;
        }
        out.push({ type: "list", kind, items });
        continue;
      }
      out.push(paragraphBlock(para, meta));
      i++;
      continue;
    }
    if (el.table) {
      const widths = meta.tableWidths?.[el.startIndex] ?? tableWidthsOf(el.table);
      const table = {
        type: "table",
        columns: el.table.columns,
        rows: el.table.tableRows.map((row) => {
          const rMeta = rowMeta(row.tableRowStyle);
          return {
            cells: row.tableCells.map((cell) => {
              const cMeta = cellMeta(cell.tableCellStyle);
              return { blocks: importBlocks(cell.content ?? [], meta, diagnostics), ...(cMeta ? { meta: cMeta } : {}) };
            }),
            ...(rMeta ? { meta: rMeta } : {}),
          };
        }),
      };
      if (widths) table.widthsPt = widths;
      out.push(table);
      i++;
      continue;
    }
    i++;
  }
  return out;
}
