import { test, expect } from "bun:test";
import { importMarkdown } from "../src/import.mjs";
import { exportMarkdown } from "../src/export.mjs";
import { parseTemplateSet, renderTemplate } from "@molde/core";

const fixture = await Bun.file(new URL("../../../../examples/templates.md", import.meta.url)).text();
const data = JSON.parse(await Bun.file(new URL("../../../../examples/proposal.json", import.meta.url)).text()).proposal[0];

const text = (block) => (block.runs ?? []).map((r) => r.text).join("");

test("importa el template MD completo", () => {
  const { blocks, diagnostics } = importMarkdown(fixture);
  expect(diagnostics.length).toBe(0);
  const set = parseTemplateSet(blocks, diagnostics);
  expect(Object.keys(set)).toEqual(["EPIC", "STORY"]);
  expect(set.EPIC.filter((n) => n.k === "inline" && n.type === "heading" && n.level === 1).length).toBe(1);
  expect(set.EPIC.filter((n) => n.k === "table").length).toBe(1);
  expect(set.STORY.filter((n) => n.k === "table").length).toBe(1);
});

test("interpreta el formato de fecha con espacio y las tablas", () => {
  const set = parseTemplateSet(importMarkdown(fixture).blocks, []);
  const h1 = set.EPIC[0];
  expect(h1.segments[0].k).toBe("var");
  expect(h1.segments[0].format).toBe("YY.MM.DD");
  const table = set.EPIC.find((n) => n.k === "table");
  expect(table.columns).toBe(2);
  expect(table.rows.length).toBe(3);
  expect(table.meta.md.align).toEqual(["left", "left"]);
});

test("importa checkbox, negritas y saltos suaves", () => {
  const set = parseTemplateSet(importMarkdown(fixture).blocks, []);
  const lists = set.EPIC.filter((n) => n.k === "listFor");
  expect(lists.map((l) => l.kind)).toEqual(["checkbox", "checkbox", "bullet"]);
  const story = lists[1].items[0][0];
  expect(story.k).toBe("inline");
  expect(story.type).toBe("paragraph");
  const firstText = story.segments.find((s) => s.k === "text");
  expect(firstText.runs.map((r) => r.text).join("")).toMatch(/Story/);
  expect(firstText.runs.every((r) => r.marks.some((m) => m.type === "bold"))).toBe(true);
  expect(story.segments.some((s) => s.k === "text" && s.runs.some((r) => r.text.includes("\u000b")))).toBe(true);
});

test("renderiza y exporta el EPIC a Markdown", () => {
  const set = parseTemplateSet(importMarkdown(fixture).blocks, []);
  const { blocks, diagnostics } = renderTemplate("EPIC", data, set);
  expect(diagnostics.length).toBe(0);
  const { markdown, diagnostics: mdDiags } = exportMarkdown(blocks);
  expect(mdDiags.length).toBe(0);
  expect(markdown).toMatch(/^# 26\.12\.01-E1 Beta del portal de clientes$/m);
  expect(markdown).toMatch(/^\| Business Goal \| .+ \|$/m);
  expect(markdown).toMatch(/^\| :--- \| :--- \|$/m);
  expect(markdown).toMatch(/^- \[ \] 100% de los clientes beta pueden iniciar sesión\.$/m);
  expect(markdown).toMatch(/^- \[ \] \*\*Story S1 - Registro en la beta\*\*  $/m);
  expect(markdown).toMatch(/^ {6}\*\*Como\*\* cliente invitado \*\*quiero\*\* activar mi cuenta desde un enlace/m);
  expect(markdown).toMatch(/^---$/m);
});

test("renderiza STORY con criterios en negrita", () => {
  const set = parseTemplateSet(importMarkdown(fixture).blocks, []);
  const { blocks } = renderTemplate("STORY", data.stories[0], set);
  const { markdown } = exportMarkdown(blocks);
  expect(markdown).toMatch(/^# 26\.12\.01-S1 Registro en la beta$/m);
  expect(markdown).toMatch(/^ {6}\*\*Dado\*\* un enlace válido, \*\*cuando\*\* el cliente lo abre, \*\*entonces\*\* ve el formulario de activación\.$/m);
  expect(markdown).toMatch(/^---$/m);
});

test("round-trip MD -> IR -> MD -> IR", () => {
  const first = importMarkdown(fixture);
  const md = exportMarkdown(first.blocks).markdown;
  const second = importMarkdown(md);
  expect(second.diagnostics.length).toBe(0);

  const skel = (blocks) =>
    blocks.map((b) => {
      if (b.type === "heading" || b.type === "paragraph") return { t: b.type, l: b.level, x: text(b) };
      if (b.type === "list") return { t: "list", k: b.kind, items: b.items.map((i) => i.blocks.map((x) => text(x))) };
      if (b.type === "table") return { t: "table", c: b.columns, rows: b.rows.map((r) => r.cells.map((c) => c.blocks.map((x) => text(x)).join(" "))) };
      return { t: b.type };
    });
  expect(skel(second.blocks)).toEqual(skel(first.blocks));
});

test("no confunde guiones bajos dentro de palabras con itálica", () => {
  const { blocks } = importMarkdown("snake_case y _esto si_");
  const runs = blocks[0].runs;
  expect(runs[0].text).toBe("snake_case y ");
  expect(runs[1]).toEqual({ text: "esto si", marks: [{ type: "italic" }] });
});

test("un pipe escapado no parte la celda", () => {
  const { blocks } = importMarkdown("| a \\| b | c |\n| --- | --- |\n| 1 | 2 |");
  expect(blocks[0].columns).toBe(2);
  expect((blocks[0].rows[0].cells[0].blocks[0].runs ?? []).map((r) => r.text).join("")).toBe("a | b");
});
