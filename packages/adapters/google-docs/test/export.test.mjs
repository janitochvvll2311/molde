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
