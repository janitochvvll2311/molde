import { test, expect } from "bun:test";
import { importTab } from "../src/import.mjs";

const tableEl = (startIndex, widths) => ({
  startIndex,
  table: {
    columns: widths.length,
    rows: 1,
    tableStyle: { tableColumnProperties: widths.map((w) => ({ widthType: "FIXED_WIDTH", width: { magnitude: w, unit: "PT" } })) },
    tableRows: [{ tableCells: widths.map(() => ({ content: [{ startIndex: 0, endIndex: 1, paragraph: { elements: [] } }] })) }],
  },
});

const tabOf = (content) => ({ documentTab: { body: { content } } });

const tabWithStyles = (content, styles) => ({ documentTab: { body: { content }, namedStyles: { styles } } });

test("import toma los anchos de columna del tableStyle", () => {
  const { blocks } = importTab(tabOf([tableEl(80, [99, 597])]), {});
  expect(blocks[0].widthsPt).toEqual([99, 597]);
});

test("meta.tableWidths tiene prioridad sobre el tableStyle", () => {
  const { blocks } = importTab(tabOf([tableEl(80, [99, 597])]), { tableWidths: { 80: [120, 400] } });
  expect(blocks[0].widthsPt).toEqual([120, 400]);
});

test("tabla sin anchos no inventa widthsPt", () => {
  const el = tableEl(80, []);
  el.table.columns = 2;
  el.table.tableRows[0].tableCells = [{ content: [] }, { content: [] }];
  const { blocks } = importTab(tabOf([el]), {});
  expect(blocks[0].widthsPt).toBeUndefined();
});

test("conserva paragraphStyle y textStyle en meta.docs", () => {
  const paragraphStyle = { namedStyleType: "HEADING_1", headingId: "h.abc", direction: "LEFT_TO_RIGHT", spaceAbove: { magnitude: 20, unit: "PT" } };
  const textStyle = { weightedFontFamily: { fontFamily: "Arial", weight: 400 }, fontSize: { magnitude: 13, unit: "PT" } };
  const el = {
    startIndex: 1,
    paragraph: { paragraphStyle, elements: [{ startIndex: 1, endIndex: 9, textRun: { content: "Título\n", textStyle } }] },
  };
  const { blocks } = importTab(tabOf([el]), {});
  expect(blocks[0].type).toBe("heading");
  expect(blocks[0].level).toBe(1);
  expect(blocks[0].meta.docs.paragraphStyle.headingId).toBeUndefined();
  expect(blocks[0].meta.docs.paragraphStyle.spaceAbove).toEqual({ magnitude: 20, unit: "PT" });
  expect(blocks[0].runs[0].meta.docs.textStyle).toEqual(textStyle);
  expect(blocks[0].runs[0].marks).toEqual([{ type: "fontSize", pt: 13 }]);
});

test("el formato efectivo del template prevalece sobre los estilos del documento", () => {
  const paragraphStyle = { namedStyleType: "HEADING_1", direction: "LEFT_TO_RIGHT" };
  const textStyle = {};
  const el = {
    startIndex: 1,
    paragraph: { paragraphStyle, elements: [{ startIndex: 1, endIndex: 6, textRun: { content: "Hola\n", textStyle } }] },
  };
  const namedStyles = {
    HEADING_1: {
      paragraphStyle: { namedStyleType: "HEADING_1", headingId: "h.named", spaceAbove: { magnitude: 20, unit: "PT" }, lineSpacing: 115 },
      textStyle: { fontSize: { magnitude: 13, unit: "PT" }, weightedFontFamily: { fontFamily: "Arial", weight: 400 } },
    },
  };
  const { blocks } = importTab(tabOf([el]), { namedStyles });
  const docs = blocks[0].meta.docs;
  expect(docs.paragraphStyle).toEqual({ namedStyleType: "HEADING_1", direction: "LEFT_TO_RIGHT" });
  expect(docs.effectiveParagraphStyle.spaceAbove).toEqual({ magnitude: 20, unit: "PT" });
  expect(docs.effectiveParagraphStyle.headingId).toBeUndefined();
  expect(docs.effectiveParagraphStyle.direction).toBe("LEFT_TO_RIGHT");
  expect(blocks[0].runs[0].meta.docs.effectiveTextStyle.fontSize).toEqual({ magnitude: 13, unit: "PT" });
});

test("resuelve el formato efectivo con los estilos de la propia pestaña", () => {
  const el = {
    startIndex: 1,
    paragraph: { paragraphStyle: { namedStyleType: "HEADING_1", direction: "LEFT_TO_RIGHT" }, elements: [{ startIndex: 1, endIndex: 6, textRun: { content: "Hola\n", textStyle: {} } }] },
  };
  const styles = [
    {
      namedStyleType: "HEADING_1",
      paragraphStyle: { namedStyleType: "HEADING_1", headingId: "h.named", spaceAbove: { magnitude: 20, unit: "PT" } },
      textStyle: { fontSize: { magnitude: 20, unit: "PT" } },
    },
  ];
  const { blocks } = importTab(tabWithStyles([el], styles), { namedStyles: { HEADING_1: { textStyle: { fontSize: { magnitude: 13, unit: "PT" } } } } });
  expect(blocks[0].runs[0].meta.docs.effectiveTextStyle.fontSize.magnitude).toBe(20);
  expect(blocks[0].meta.docs.effectiveParagraphStyle.spaceAbove.magnitude).toBe(20);
});

test("conserva estilos de listas, filas y celdas", () => {
  const cellStyle = { contentAlignment: "TOP", paddingTop: { magnitude: 5, unit: "PT" }, rowSpan: 1, columnSpan: 1 };
  const rowStyle = { tableHeader: true, minRowHeight: { unit: "PT" } };
  const table = {
    startIndex: 80,
    table: {
      columns: 2,
      rows: 1,
      tableStyle: { tableColumnProperties: [{ width: { magnitude: 99, unit: "PT" } }, { width: { magnitude: 597, unit: "PT" } }] },
      tableRows: [
        {
          tableRowStyle: rowStyle,
          tableCells: [
            { tableCellStyle: cellStyle, content: [{ startIndex: 82, endIndex: 90, paragraph: { paragraphStyle: { namedStyleType: "NORMAL_TEXT", indentStart: { magnitude: 36, unit: "PT" } }, elements: [] } }] },
            { tableCellStyle: cellStyle, content: [] },
          ],
        },
      ],
    },
  };
  const bullet = { startIndex: 200, paragraph: { bullet: { listId: "kix.1", nestingLevel: 0 }, paragraphStyle: { namedStyleType: "NORMAL_TEXT", indentStart: { magnitude: 36, unit: "PT" } }, elements: [{ startIndex: 200, endIndex: 206, textRun: { content: "Item\n", textStyle: {} } }] } };
  const { blocks } = importTab(tabOf([table, bullet]), { listKinds: { "kix.1": "checkbox" } });
  expect(blocks[0].rows[0].meta.docs.tableRowStyle.tableHeader).toBe(true);
  expect(blocks[0].rows[0].cells[0].meta.docs.tableCellStyle).toEqual(cellStyle);
  expect(blocks[1].kind).toBe("checkbox");
  expect(blocks[1].items[0].blocks[0].meta.docs.paragraphStyle.indentStart).toEqual({ magnitude: 36, unit: "PT" });
});

test("importa una regla horizontal", () => {
  const el = {
    startIndex: 1,
    paragraph: { paragraphStyle: {}, elements: [{ horizontalRule: {} }] },
  };
  const { blocks } = importTab(tabOf([el]), {});
  expect(blocks[0].type).toBe("rule");
});

test("importa un párrafo vacío con borde inferior como regla", () => {
  const el = {
    startIndex: 1,
    paragraph: {
      paragraphStyle: { borderBottom: { width: { magnitude: 1, unit: "PT" } } },
      elements: [],
    },
  };
  const { blocks } = importTab(tabOf([el]), {});
  expect(blocks[0].type).toBe("rule");
});

test("convierte marcas de estilo de Docs al IR", () => {
  const textStyle = {
    bold: true,
    italic: true,
    underline: true,
    strikethrough: true,
    link: { url: "https://example.com" },
    foregroundColor: { color: { rgbColor: { red: 17 / 255, green: 34 / 255, blue: 51 / 255 } } },
    fontSize: { magnitude: 13, unit: "PT" },
  };
  const el = {
    startIndex: 1,
    paragraph: {
      paragraphStyle: { namedStyleType: "NORMAL_TEXT" },
      elements: [{ startIndex: 1, endIndex: 6, textRun: { content: "Hola\n", textStyle } }],
    },
  };
  const { blocks } = importTab(tabOf([el]), {});
  expect(blocks[0].runs[0].marks).toEqual([
    { type: "bold" },
    { type: "italic" },
    { type: "underline" },
    { type: "strike" },
    { type: "link", href: "https://example.com" },
    { type: "color", value: "#112233" },
    { type: "fontSize", pt: 13 },
  ]);
});
