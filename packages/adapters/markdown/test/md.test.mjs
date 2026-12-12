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
  const story = lists[1].items[0].blocks[0];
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

test("importa y exporta tablas de una columna", () => {
  const { blocks } = importMarkdown("| a |\n| :--- |\n| b |");
  expect(blocks[0].type).toBe("table");
  expect(blocks[0].columns).toBe(1);
  expect(blocks[0].meta.md.align).toEqual(["left"]);
  expect(exportMarkdown(blocks).markdown).toContain("| a |");
});

test("un párrafo que empieza con pipe no se descarta", () => {
  const { blocks } = importMarkdown("| esto no es tabla\nsiguiente linea");
  expect(blocks.length).toBe(1);
  expect(text(blocks[0])).toBe("| esto no es tabla siguiente linea");
});

test("conserva el estado checked de los checkboxes", () => {
  const { blocks } = importMarkdown("- [x] hecho\n- [ ] pendiente");
  const markdown = exportMarkdown(blocks).markdown;
  expect(markdown).toContain("- [x] hecho");
  expect(markdown).toContain("- [ ] pendiente");
});

test("conserva el inicio de las listas ordenadas", () => {
  const { blocks } = importMarkdown("3. tres\n4. cuatro");
  expect(blocks[0].start).toBe(3);
  const markdown = exportMarkdown(blocks).markdown;
  expect(markdown).toContain("3. tres");
  expect(markdown).toContain("4. cuatro");
});

test("completa celdas faltantes de una fila de tabla", () => {
  const { blocks } = importMarkdown("| a | b |\n| --- | --- |\n| 1 |");
  expect(blocks[0].rows[1].cells.length).toBe(2);
  expect(text(blocks[0].rows[1].cells[1].blocks[0])).toBe("");
});

test("round-trip de listas anidadas", () => {
  const { blocks } = importMarkdown("- uno\n  - dos\n  - tres\n- cuatro");
  const markdown = exportMarkdown(blocks).markdown;
  expect(markdown).toContain("  - dos");
  expect(markdown).toContain("  - tres");
  expect(importMarkdown(markdown).diagnostics.length).toBe(0);
});

test("separa listas de distinto tipo", () => {
  const { blocks } = importMarkdown("- [x] uno\n- [ ] dos\n\n3. tres\n4. cuatro");
  expect(blocks.length).toBe(2);
  expect(blocks[0].kind).toBe("checkbox");
  expect(blocks[1].kind).toBe("ordered");
  expect(blocks[1].start).toBe(3);
});

test("no exporta tablas vacías", () => {
  const { markdown } = exportMarkdown([{ type: "table", columns: 2, rows: [] }]);
  expect(markdown.trim()).toBe("");
});

test("importa code fences como texto plano con diagnóstico", () => {
  const { blocks, diagnostics } = importMarkdown("```js\nconst x = 1;\n```");
  expect(diagnostics[0].code).toBe("CODE_BLOCK_AS_TEXT");
  expect(text(blocks[0])).toBe("const x = 1;");
});

test("diagnostica bloques no soportados al exportar", () => {
  const { markdown, diagnostics } = exportMarkdown([{ type: "code", text: "x" }]);
  expect(markdown.trim()).toBe("");
  expect(diagnostics[0].code).toBe("MD_BLOCK_UNSUPPORTED");
});

test("importa tablas GFM sin pipe inicial", () => {
  const { blocks } = importMarkdown("a | b\n--- | ---\n1 | 2");
  expect(blocks[0].type).toBe("table");
  expect(blocks[0].columns).toBe(2);
  expect(text(blocks[0].rows[1].cells[0].blocks[0])).toBe("1");
  expect(text(blocks[0].rows[1].cells[1].blocks[0])).toBe("2");
});

test("no confunde un párrafo con pipe con una tabla", () => {
  const { blocks } = importMarkdown("Texto con | pipe\n---\n");
  expect(blocks[0].type).toBe("paragraph");
  expect(text(blocks[0])).toBe("Texto con | pipe");
  expect(blocks[1].type).toBe("rule");
});

test("renderiza condicionales importados de Markdown", () => {
  const md = [
    "@template T",
    "",
    "@if {{show}}",
    "",
    "Sí",
    "",
    "@else",
    "",
    "No",
    "",
    "@endif",
    "",
    "Inline @if {{show}}activo@endif.",
    "",
    "@endtemplate",
  ].join("\n");
  const set = parseTemplateSet(importMarkdown(md).blocks, []);
  const yes = exportMarkdown(renderTemplate("T", { show: true }, set).blocks).markdown;
  const no = exportMarkdown(renderTemplate("T", { show: false }, set).blocks).markdown;
  expect(yes).toContain("Sí");
  expect(yes).toContain("Inline activo.");
  expect(no).toContain("No");
  expect(no).not.toContain("activo");
});

test("las directivas no necesitan líneas en blanco", () => {
  const md = [
    "@template T",
    "@if {{show}}",
    "Sí",
    "@else",
    "No",
    "@endif",
    "@endtemplate",
  ].join("\n");
  const { blocks, diagnostics } = importMarkdown(md);
  expect(diagnostics.length).toBe(0);
  const set = parseTemplateSet(blocks, []);
  expect(Object.keys(set)).toEqual(["T"]);
  expect(exportMarkdown(renderTemplate("T", { show: true }, set).blocks).markdown.trim()).toBe("Sí");
  expect(exportMarkdown(renderTemplate("T", { show: false }, set).blocks).markdown.trim()).toBe("No");
});

test("conserva espacios extremos al aplicar marcas sin retroceso", () => {
  const long = " ".repeat(20000);
  const { markdown, diagnostics } = exportMarkdown([
    { type: "paragraph", runs: [{ text: `${long}hola${long}`, marks: [{ type: "bold" }] }] },
  ]);
  expect(diagnostics.length).toBe(0);
  expect(markdown).toBe(`${long}**hola**${long}\n`);
});
