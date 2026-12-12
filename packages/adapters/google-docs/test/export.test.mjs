import { test, expect } from "bun:test";
import { writeBlocks } from "../src/export.mjs";

const docOf = (content) => ({
  tabs: [
    {
      tabProperties: { tabId: "tab-1", title: "TEMPLATES" },
      documentTab: { body: { content } },
    },
  ],
});

function fakeSession(doc) {
  const batches = [];
  return {
    batches,
    getDoc: () => doc,
    batchUpdate: async (requests) => {
      batches.push(requests);
      return { replies: [] };
    },
  };
}

test("escribe un párrafo a través del cliente inyectado", async () => {
  const session = fakeSession(docOf([{ startIndex: 1, endIndex: 11, paragraph: {} }]));
  const result = await writeBlocks(session, "tab-1", [
    { type: "paragraph", runs: [{ text: "Hola", marks: [] }] },
  ]);

  expect(result.blocks).toBe(1);
  expect(session.batches.length).toBe(1);
  expect(session.batches[0]).toEqual([
    { insertText: { location: { tabId: "tab-1", index: 10 }, text: "Hola\n" } },
  ]);
  expect(result.requests[0].note).toBe("paragraph");
});

test("escribe una lista checkbox con el preset correcto", async () => {
  const session = fakeSession(docOf([{ startIndex: 1, endIndex: 11, paragraph: {} }]));
  await writeBlocks(session, "tab-1", [
    {
      type: "list",
      kind: "checkbox",
      items: [{ blocks: [{ type: "paragraph", runs: [{ text: "Uno", marks: [] }] }] }],
    },
  ]);

  expect(session.batches.length).toBe(2);
  expect(session.batches[0][0].insertText.text).toBe("Uno\n");
  expect(session.batches[1][0].createParagraphBullets.bulletPreset).toBe("BULLET_CHECKBOX");
});

test("recrea una regla como párrafo con borde inferior", async () => {
  const session = fakeSession(docOf([{ startIndex: 1, endIndex: 11, paragraph: {} }]));
  await writeBlocks(session, "tab-1", [{ type: "rule" }]);

  expect(session.batches.length).toBe(1);
  expect(session.batches[0][0].insertText.text).toBe("\n");
  expect(session.batches[0][1].updateParagraphStyle.paragraphStyle.borderBottom.width.magnitude).toBe(1);
});

test("rechaza una pestaña inexistente", async () => {
  const session = fakeSession(docOf([{ startIndex: 1, endIndex: 11, paragraph: {} }]));
  await expect(writeBlocks(session, "otra", [])).rejects.toThrow(/No encontré la pestaña/);
});

function tableSession() {
  const batches = [];
  const doc = {
    tabs: [
      {
        tabProperties: { tabId: "tab-1", title: "TEMPLATES" },
        documentTab: { body: { content: [{ startIndex: 1, endIndex: 11, paragraph: {} }] } },
      },
    ],
  };
  return {
    batches,
    getDoc: () => doc,
    batchUpdate: async (requests) => {
      batches.push(requests);
      for (const req of requests) {
        if (!req.insertTable) continue;
        const { rows, columns, location } = req.insertTable;
        const start = location.index;
        const table = {
          startIndex: start,
          endIndex: start + 100,
          table: {
            columns,
            tableRows: Array.from({ length: rows }, (_, r) => ({
              tableCells: Array.from({ length: columns }, (_, c) => ({
                content: [
                  {
                    startIndex: start + 2 + (r * columns + c) * 10,
                    endIndex: start + 2 + (r * columns + c) * 10,
                    paragraph: {},
                  },
                ],
              })),
            })),
          },
        };
        doc.tabs[0].documentTab.body.content.push(table);
      }
      return { replies: [] };
    },
  };
}

test("escribe una tabla con celdas, anchos y estilos", async () => {
  const session = tableSession();
  const table = {
    type: "table",
    columns: 2,
    widthsPt: [100, 200],
    rows: [
      {
        meta: { docs: { tableRowStyle: { minRowHeight: { magnitude: 20, unit: "PT" } } } },
        cells: [
          {
            blocks: [{ type: "paragraph", runs: [{ text: "A", marks: [] }] }],
            meta: { docs: { tableCellStyle: { paddingTop: { magnitude: 2, unit: "PT" } } } },
          },
          { blocks: [{ type: "paragraph", runs: [{ text: "B", marks: [] }] }] },
        ],
      },
      {
        cells: [
          { blocks: [] },
          { blocks: [{ type: "paragraph", runs: [{ text: "D", marks: [] }] }] },
        ],
      },
    ],
  };

  const result = await writeBlocks(session, "tab-1", [table]);
  expect(result.blocks).toBe(1);

  const notes = result.requests.map((r) => r.note);
  expect(notes).toContain("table");
  expect(notes).toContain("table-cell");
  expect(notes).toContain("table-widths");
  expect(notes).toContain("table-cell-styles");

  const cellText = result.requests
    .filter((r) => r.note === "table-cell")
    .flatMap((r) => r.requests)
    .filter((req) => req.insertText)
    .map((req) => req.insertText.text)
    .join("");
  expect(cellText).toContain("A");
  expect(cellText).toContain("B");
  expect(cellText).toContain("D");

  const widthReq = result.requests.find((r) => r.note === "table-widths").requests;
  expect(widthReq[0].updateTableColumnProperties.tableColumnProperties.width.magnitude).toBe(100);
  expect(widthReq[1].updateTableColumnProperties.tableColumnProperties.width.magnitude).toBe(200);
});

test("no escribe listas vacías", async () => {
  const session = fakeSession(docOf([{ startIndex: 1, endIndex: 11, paragraph: {} }]));
  const result = await writeBlocks(session, "tab-1", [{ type: "list", kind: "checkbox", items: [] }]);
  expect(result.requests.length).toBe(0);
  expect(session.batches.length).toBe(0);
});

test("aplana listas anidadas al escribir en Docs", async () => {
  const session = fakeSession(docOf([{ startIndex: 1, endIndex: 11, paragraph: {} }]));
  const block = {
    type: "list",
    kind: "bullet",
    items: [
      {
        blocks: [
          { type: "paragraph", runs: [{ text: "A", marks: [] }] },
          {
            type: "list",
            kind: "bullet",
            items: [{ blocks: [{ type: "paragraph", runs: [{ text: "B", marks: [] }] }] }],
          },
        ],
      },
    ],
  };
  await writeBlocks(session, "tab-1", [block]);
  const inserts = session.batches.flat().filter((r) => r.insertText).map((r) => r.insertText.text);
  expect(inserts).toEqual(["A\n", "B\n"]);
});

test("aplica marcas de texto al escribir", async () => {
  const session = fakeSession(docOf([{ startIndex: 1, endIndex: 11, paragraph: {} }]));
  const block = {
    type: "paragraph",
    runs: [
      {
        text: "Hola",
        marks: [
          { type: "bold" },
          { type: "italic" },
          { type: "underline" },
          { type: "strike" },
          { type: "color", value: "#112233" },
          { type: "fontSize", pt: 13 },
        ],
      },
    ],
  };
  await writeBlocks(session, "tab-1", [block]);
  const req = session.batches.flat().find((r) => r.updateTextStyle);
  expect(req.updateTextStyle.textStyle.bold).toBe(true);
  expect(req.updateTextStyle.textStyle.italic).toBe(true);
  expect(req.updateTextStyle.textStyle.underline).toBe(true);
  expect(req.updateTextStyle.textStyle.strikethrough).toBe(true);
  expect(req.updateTextStyle.textStyle.foregroundColor.color.rgbColor).toEqual({
    red: 17 / 255,
    green: 34 / 255,
    blue: 51 / 255,
  });
  expect(req.updateTextStyle.textStyle.fontSize).toEqual({ magnitude: 13, unit: "PT" });
});

test("un link manda sobre underline y color", async () => {
  const session = fakeSession(docOf([{ startIndex: 1, endIndex: 11, paragraph: {} }]));
  const block = {
    type: "paragraph",
    runs: [
      {
        text: "l",
        marks: [
          { type: "underline" },
          { type: "color", value: "#ff0000" },
          { type: "link", href: "https://x.y" },
        ],
      },
    ],
  };
  await writeBlocks(session, "tab-1", [block]);
  const req = session.batches.flat().find((r) => r.updateTextStyle);
  expect(req.updateTextStyle.textStyle.link).toEqual({ url: "https://x.y" });
  expect(req.updateTextStyle.textStyle.underline).toBeUndefined();
  expect(req.updateTextStyle.textStyle.foregroundColor).toBeUndefined();
});

test("elimina el párrafo en blanco antes de una tabla", async () => {
  const doc = docOf([
    { startIndex: 1, endIndex: 11, paragraph: { elements: [{ textRun: { content: "Antes\n" } }] } },
    { startIndex: 11, endIndex: 12, paragraph: { elements: [{ textRun: { content: "\n" } }] } },
    { startIndex: 12, endIndex: 20, table: {} },
  ]);
  const session = fakeSession(doc);
  await writeBlocks(session, "tab-1", []);
  const req = session.batches.flat().find((r) => r.deleteContentRange);
  expect(req.deleteContentRange.range).toEqual({ tabId: "tab-1", startIndex: 10, endIndex: 11 });
});
