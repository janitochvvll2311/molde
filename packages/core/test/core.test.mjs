import { test, expect } from "bun:test";
import { parseTemplateSet, renderTemplate } from "../src/index.mjs";

const p = (text, marks = []) => ({ type: "paragraph", runs: [{ text, marks }] });
const h = (level, text) => ({ type: "heading", level, runs: [{ text }] });
const cell = (...blocks) => ({ blocks });
const row = (...cells) => ({ cells });
const table = (columns, rows) => ({ type: "table", columns, rows });

const text = (block) => (block.runs ?? []).map((r) => r.text).join("");

test("inline foreach", () => {
  const set = parseTemplateSet([p("@template T"), p("Hola @foreach {{owners}}{{name}} ({{role}}) · @endforeach"), p("@endtemplate")]);
  const { blocks, diagnostics } = renderTemplate("T", { owners: [{ name: "Ana", role: "PM" }, { name: "Luis", role: "Dev" }] }, set);
  expect(text(blocks[0])).toBe("Hola Ana (PM) · Luis (Dev) · ");
  expect(diagnostics.length).toBe(0);
});

test("inline foreach anidado", () => {
  const set = parseTemplateSet([
    p("@template T"),
    p("@foreach {{groups}}{{name}}: @foreach {{items}}{{this}}, @endforeach@endforeach"),
    p("@endtemplate"),
  ]);
  const { blocks } = renderTemplate("T", { groups: [{ name: "A", items: ["x", "y"] }, { name: "B", items: ["z"] }] }, set);
  expect(text(blocks[0])).toBe("A: x, y, B: z, ");
});

test("block foreach", () => {
  const set = parseTemplateSet([
    p("@template L"),
    p("@foreach {{items}}"),
    h(2, "{{title}}"),
    p("@endforeach"),
    p("@endtemplate"),
  ]);
  const { blocks } = renderTemplate("L", { items: [{ title: "Uno" }, { title: "Dos" }] }, set);
  expect(blocks.length).toBe(2);
  expect(blocks[0].type).toBe("heading");
  expect(text(blocks[1])).toBe("Dos");
});

test("@use con contexto", () => {
  const set = parseTemplateSet([
    p("@template ITEM"),
    h(2, "{{title}}"),
    p("@endtemplate"),
    p("@template LIST"),
    p("@foreach {{items}}"),
    p("@use ITEM {{this}}"),
    p("@endforeach"),
    p("@endtemplate"),
  ]);
  const { blocks, diagnostics } = renderTemplate("LIST", { items: [{ title: "A" }, { title: "B" }] }, set);
  expect(blocks.length).toBe(2);
  expect(text(blocks[0])).toBe("A");
  expect(diagnostics.length).toBe(0);
});

test("foreach sobre una lista", () => {
  const list = { type: "list", kind: "checkbox", items: [{ blocks: [p("{{title}}")] }] };
  const set = parseTemplateSet([
    p("@template L"),
    p("@foreach {{items}}"),
    list,
    p("@endforeach"),
    p("@endtemplate"),
  ]);
  const { blocks, diagnostics } = renderTemplate("L", { items: [{ title: "Uno" }, { title: "Dos" }] }, set);
  expect(blocks.length).toBe(1);
  expect(blocks[0].type).toBe("list");
  expect(blocks[0].items.length).toBe(2);
  expect(text(blocks[0].items[1].blocks[0])).toBe("Dos");
  expect(diagnostics.length).toBe(0);
});

test("filas de tabla", () => {
  const set = parseTemplateSet([
    p("@template T"),
    table(2, [
      row(cell(p("KPI")), cell(p("Desc"))),
      row(cell(p("@foreach {{metrics}}")), cell(p("{{description}}"))),
      row(cell(p("@endforeach")), cell(p(""))),
    ]),
    p("@endtemplate"),
  ]);
  const { blocks, diagnostics } = renderTemplate("T", { metrics: [{ description: "Uno" }, { description: "Dos" }] }, set);
  expect(blocks[0].type).toBe("table");
  expect(blocks[0].rows.length).toBe(3);
  expect(text(blocks[0].rows[1].cells[1].blocks[0])).toBe("Uno");
  expect(text(blocks[0].rows[2].cells[1].blocks[0])).toBe("Dos");
  expect(diagnostics.length).toBe(0);
});

test("formato de fecha", () => {
  const set = parseTemplateSet([p("@template D"), p("{{timestamp:format YYYY.MM.DD}}"), p("@endtemplate")]);
  const { blocks } = renderTemplate("D", { timestamp: "2026-12-01" }, set);
  expect(text(blocks[0])).toBe("2026.12.01");
});

test("formato de fecha con YY", () => {
  const set = parseTemplateSet([p("@template D"), p("{{timestamp:format YY.MM.DD}}"), p("@endtemplate")]);
  const { blocks } = renderTemplate("D", { timestamp: "2026-12-01" }, set);
  expect(text(blocks[0])).toBe("26.12.01");
});

test("formato con espacio después de los dos puntos", () => {
  const set = parseTemplateSet([p("@template D"), p("{{timestamp: format YY.MM.DD}}"), p("@endtemplate")]);
  const { blocks } = renderTemplate("D", { timestamp: "2026-12-01" }, set);
  expect(text(blocks[0])).toBe("26.12.01");
});

test("interpreta negritas e itálicas en los valores", () => {
  const set = parseTemplateSet([p("@template T"), p("{{texto}}"), p("@endtemplate")]);
  const { blocks } = renderTemplate("T", { texto: "Hola **mundo** y *fin*" }, set);
  expect(blocks[0].runs.map((r) => [r.text, r.marks])).toEqual([
    ["Hola ", []],
    ["mundo", [{ type: "bold" }]],
    [" y ", []],
    ["fin", [{ type: "italic" }]],
  ]);
});

test("interpreta MD en el default y conserva marcas del template", () => {
  const block = { type: "paragraph", runs: [{ text: "{{texto:**falta**}}", marks: [{ type: "italic" }] }] };
  const set = parseTemplateSet([p("@template T"), block, p("@endtemplate")]);
  const { blocks } = renderTemplate("T", {}, set);
  expect(text(blocks[0])).toBe("Falta");
  expect(blocks[0].runs[0].marks).toEqual([{ type: "italic" }, { type: "bold" }]);
});

test("mayúscula inicial y sin puntos repetidos", () => {
  const set = parseTemplateSet([p("@template T"), p("{{texto}}"), p("@endtemplate")]);
  const { blocks } = renderTemplate("T", { texto: "hola mundo.." }, set);
  expect(text(blocks[0])).toBe("Hola mundo.");
});

test("@@ escapa una arroba literal", () => {
  const set = parseTemplateSet([p("@template T"), p("Correo @@casa y directiva @@foreach literal"), p("@endtemplate")]);
  const { blocks, diagnostics } = renderTemplate("T", {}, set);
  expect(text(blocks[0])).toBe("Correo @casa y directiva @foreach literal");
  expect(diagnostics.length).toBe(0);
});

test("@@ escapa directivas al inicio de un párrafo", () => {
  const set = parseTemplateSet([p("@template T"), p("@@use OTRA {{x}}"), p("@endtemplate")]);
  const { blocks, diagnostics } = renderTemplate("T", { x: "valor" }, set);
  expect(text(blocks[0])).toBe("@use OTRA valor");
  expect(diagnostics.length).toBe(0);
});

test("@@ escapa una arroba en el default", () => {
  const set = parseTemplateSet([p("@template T"), p("{{x:@@override}}"), p("@endtemplate")]);
  const { blocks } = renderTemplate("T", {}, set);
  expect(text(blocks[0])).toBe("@override");
});

test("conserva meta de párrafo, runs y listas al renderizar", () => {
  const blockMeta = { docs: { paragraphStyle: { spaceAbove: { magnitude: 20, unit: "PT" } } } };
  const runMeta = { docs: { textStyle: { weightedFontFamily: { fontFamily: "Arial", weight: 400 } } } };
  const listMeta = { docs: { paragraphStyle: { indentStart: { magnitude: 36, unit: "PT" } } } };
  const list = { type: "list", kind: "checkbox", items: [{ blocks: [{ type: "paragraph", runs: [{ text: "{{title}}", meta: runMeta }], meta: blockMeta }] }] };
  const set = parseTemplateSet([
    p("@template T"),
    { type: "heading", level: 1, runs: [{ text: "{{title}}", meta: runMeta }], meta: blockMeta },
    list,
    p("@endtemplate"),
  ]);
  const { blocks } = renderTemplate("T", { title: "Hola" }, set);
  expect(blocks[0].meta).toEqual(blockMeta);
  expect(blocks[0].runs[0].meta).toEqual(runMeta);
  expect(blocks[1].items[0].blocks[0].meta).toEqual(blockMeta);
  expect(blocks[1].items[0].blocks[0].runs[0].meta).toEqual(runMeta);
});

test("meta viaja a través de @foreach y tablas", () => {
  const cellMeta = { docs: { tableCellStyle: { contentAlignment: "TOP" } } };
  const rowMeta = { docs: { tableRowStyle: { tableHeader: true } } };
  const c = (block) => ({ blocks: [block], meta: cellMeta });
  const r = (...cells) => ({ cells, meta: rowMeta });
  const set = parseTemplateSet([
    p("@template T"),
    table(2, [
      r(c(p("@foreach {{items}}")), c(p("{{title}}"))),
      r(c(p("@endforeach")), c(p(""))),
    ]),
    p("@endtemplate"),
  ]);
  const { blocks } = renderTemplate("T", { items: [{ title: "A" }, { title: "B" }] }, set);
  expect(blocks[0].rows.length).toBe(2);
  expect(blocks[0].rows[0].meta).toEqual(rowMeta);
  expect(blocks[0].rows[0].cells[1].meta).toEqual(cellMeta);
  expect(blocks[0].rows[1].cells[1].meta).toEqual(cellMeta);
});

test("default y warning", () => {
  const set = parseTemplateSet([p("@template T"), p("{{goal:Main objective}}"), p("@endtemplate")]);
  const { blocks, diagnostics } = renderTemplate("T", {}, set);
  expect(text(blocks[0])).toBe("Main objective");
  expect(diagnostics[0].code).toBe("MISSING_PATH");
  expect(diagnostics[0].defaultUsed).toBe("Main objective");
});

test("conserva marcas al sustituir", () => {
  const block = { type: "paragraph", runs: [{ text: "Hola ", marks: [] }, { text: "{{name}}", marks: [{ type: "bold" }] }] };
  const set = parseTemplateSet([p("@template T"), block, p("@endtemplate")]);
  const { blocks } = renderTemplate("T", { name: "Ana" }, set);
  expect(blocks[0].runs[1]).toEqual({ text: "Ana", marks: [{ type: "bold" }] });
});

test("interpreta marcas inline completas en los valores", () => {
  const set = parseTemplateSet([p("@template T"), p("{{texto}}"), p("@endtemplate")]);
  const { blocks } = renderTemplate(
    "T",
    { texto: "**b** *i* ~~s~~ `c` [l](https://x.y) <u>u</u>" },
    set,
  );
  expect(blocks[0].runs.map((r) => [r.text, r.marks])).toEqual([
    ["B", [{ type: "bold" }]],
    [" ", []],
    ["i", [{ type: "italic" }]],
    [" ", []],
    ["s", [{ type: "strike" }]],
    [" ", []],
    ["c", [{ type: "code" }]],
    [" ", []],
    ["l", [{ type: "link", href: "https://x.y" }]],
    [" ", []],
    ["u", [{ type: "underline" }]],
  ]);
});

test("no confunde guiones bajos dentro de palabras en valores", () => {
  const set = parseTemplateSet([p("@template T"), p("{{texto}}"), p("@endtemplate")]);
  const { blocks } = renderTemplate("T", { texto: "snake_case y _esto si_" }, set);
  expect(blocks[0].runs[0].text).toBe("Snake_case y ");
  expect(blocks[0].runs[1]).toEqual({ text: "esto si", marks: [{ type: "italic" }] });
});

test("diagnostica un foreach inline sin cierre", () => {
  const diagnostics = [];
  parseTemplateSet([p("@template T"), p("Hola @foreach {{items}}{{this}}"), p("@endtemplate")], diagnostics);
  expect(diagnostics.some((d) => d.code === "UNCLOSED_FOREACH")).toBe(true);
});

test("conserva checked y start de las listas al renderizar", () => {
  const list = {
    type: "list",
    kind: "checkbox",
    items: [{ blocks: [p("{{title}}")], checked: true }],
  };
  const set = parseTemplateSet([p("@template T"), list, p("@endtemplate")]);
  const { blocks } = renderTemplate("T", { title: "hecho" }, set);
  expect(blocks[0].items[0].checked).toBe(true);

  const ordered = {
    type: "list",
    kind: "ordered",
    start: 3,
    items: [{ blocks: [p("tres")] }],
  };
  const set2 = parseTemplateSet([p("@template L"), ordered, p("@endtemplate")]);
  const { blocks: blocks2 } = renderTemplate("L", {}, set2);
  expect(blocks2[0].start).toBe(3);
});

test("conserva checked en listFor", () => {
  const list = {
    type: "list",
    kind: "checkbox",
    items: [{ blocks: [p("{{title}}")], checked: true }],
  };
  const set = parseTemplateSet([
    p("@template T"),
    p("@foreach {{items}}"),
    list,
    p("@endforeach"),
    p("@endtemplate"),
  ]);
  const { blocks } = renderTemplate("T", { items: [{ title: "a" }, { title: "b" }] }, set);
  expect(blocks[0].type).toBe("list");
  expect(blocks[0].items.length).toBe(2);
  expect(blocks[0].items[0].checked).toBe(true);
  expect(blocks[0].items[1].checked).toBe(true);
});

test("no duplica texto antes de una variable sin cierre", () => {
  const diagnostics = [];
  const set = parseTemplateSet([p("@template T"), p("Hola {{x"), p("@endtemplate")], diagnostics);
  const { blocks } = renderTemplate("T", {}, set);
  expect(text(blocks[0])).toBe("Hola {{x");
  expect(diagnostics.some((d) => d.code === "UNCLOSED_VARIABLE")).toBe(true);
});

test("@use detecta recursión", () => {
  const set = parseTemplateSet([p("@template A"), p("@use A {{this}}"), p("@endtemplate")]);
  const { diagnostics } = renderTemplate("A", {}, set);
  expect(diagnostics.some((d) => d.code === "RECURSION_LIMIT")).toBe(true);
});

test("renderTemplate avisa si falta la plantilla", () => {
  const { blocks, diagnostics } = renderTemplate("NOPE", {}, {});
  expect(blocks).toEqual([]);
  expect(diagnostics[0].code).toBe("TEMPLATE_NOT_FOUND");
});

test("capitaliza aunque haya espacios delante", () => {
  const block = { type: "paragraph", runs: [{ text: "  " }, { text: "hola" }] };
  const set = parseTemplateSet([p("@template T"), block, p("@endtemplate")]);
  const { blocks } = renderTemplate("T", {}, set);
  expect(text(blocks[0])).toBe("  Hola");
});

test("default con dos puntos escapados", () => {
  const set = parseTemplateSet([p("@template T"), p("{{x:uno\\:dos}}"), p("@endtemplate")]);
  const { blocks } = renderTemplate("T", {}, set);
  expect(text(blocks[0])).toBe("Uno:dos");
});

test("@start/@end funcionan como alias de template", () => {
  const set = parseTemplateSet([p("@start T"), p("{{x}}"), p("@end T")]);
  expect(Object.keys(set)).toEqual(["T"]);
});

test("diagnostica un foreach de bloque sin cierre", () => {
  const diagnostics = [];
  parseTemplateSet([p("@template T"), p("@foreach {{items}}"), p("x"), p("@endtemplate")], diagnostics);
  expect(diagnostics.some((d) => d.code === "UNCLOSED_FOREACH")).toBe(true);
});

test("diagnostica un @use inválido", () => {
  const diagnostics = [];
  parseTemplateSet([p("@template T"), p("@use"), p("@endtemplate")], diagnostics);
  expect(diagnostics.some((d) => d.code === "INVALID_USE")).toBe(true);
});

test("diagnostica una fila de tabla sin @endforeach", () => {
  const diagnostics = [];
  const t = table(2, [row(cell(p("@foreach {{items}}")), cell(p("x")))]);
  parseTemplateSet([p("@template T"), t, p("@endtemplate")], diagnostics);
  expect(diagnostics.some((d) => d.code === "ROW_LOOP_UNCLOSED")).toBe(true);
});

test("diagnostica foreach de bloque sobre un no-array", () => {
  const set = parseTemplateSet([
    p("@template T"),
    p("@foreach {{items}}"),
    p("x"),
    p("@endforeach"),
    p("@endtemplate"),
  ]);
  const { diagnostics } = renderTemplate("T", { items: "nope" }, set);
  expect(diagnostics.some((d) => d.code === "FOREACH_NOT_ARRAY")).toBe(true);
});

test("diagnostica listFor sobre un no-array", () => {
  const list = { type: "list", kind: "bullet", items: [{ blocks: [p("x")] }] };
  const set = parseTemplateSet([
    p("@template T"),
    p("@foreach {{items}}"),
    list,
    p("@endforeach"),
    p("@endtemplate"),
  ]);
  const { diagnostics } = renderTemplate("T", { items: "nope" }, set);
  expect(diagnostics.some((d) => d.code === "FOREACH_NOT_ARRAY")).toBe(true);
});

test("diagnostica rowGroup sobre un no-array", () => {
  const t = table(2, [
    row(cell(p("@foreach {{items}}")), cell(p("x"))),
    row(cell(p("@endforeach")), cell(p(""))),
  ]);
  const set = parseTemplateSet([p("@template T"), t, p("@endtemplate")]);
  const { diagnostics } = renderTemplate("T", { items: "nope" }, set);
  expect(diagnostics.some((d) => d.code === "FOREACH_NOT_ARRAY")).toBe(true);
});

test("diagnostica foreach inline sobre un no-array", () => {
  const set = parseTemplateSet([
    p("@template T"),
    p("Hola @foreach {{items}}{{this}}@endforeach"),
    p("@endtemplate"),
  ]);
  const { diagnostics } = renderTemplate("T", { items: "nope" }, set);
  expect(diagnostics.some((d) => d.code === "FOREACH_NOT_ARRAY")).toBe(true);
});

test("diagnostica @use a una plantilla inexistente", () => {
  const set = parseTemplateSet([p("@template A"), p("@use B {{this}}"), p("@endtemplate")]);
  const { diagnostics } = renderTemplate("A", {}, set);
  expect(diagnostics.some((d) => d.code === "TEMPLATE_NOT_FOUND")).toBe(true);
});

test("diagnostica una fecha sin valor", () => {
  const set = parseTemplateSet([p("@template T"), p("{{x:format YYYY}}"), p("@endtemplate")]);
  const { diagnostics } = renderTemplate("T", {}, set);
  expect(diagnostics.some((d) => d.code === "MISSING_PATH")).toBe(true);
});

test("diagnostica una variable sin default", () => {
  const set = parseTemplateSet([p("@template T"), p("{{x}}"), p("@endtemplate")]);
  const { diagnostics } = renderTemplate("T", {}, set);
  expect(diagnostics.some((d) => d.code === "MISSING_PATH")).toBe(true);
});

test("elimina el párrafo vacío final", () => {
  const set = parseTemplateSet([p("@template T"), p("Hola"), p(""), p("@endtemplate")]);
  const { blocks } = renderTemplate("T", {}, set);
  expect(blocks.length).toBe(1);
  expect(text(blocks[0])).toBe("Hola");
});

test("respeta escapes markdown en valores", () => {
  const set = parseTemplateSet([p("@template T"), p("{{x}}"), p("@endtemplate")]);
  const { blocks } = renderTemplate("T", { x: "\\*no\\* \\`code\\`" }, set);
  expect(text(blocks[0])).toBe("*no* `code`");
  expect(blocks[0].runs.every((r) => (r.marks ?? []).length === 0)).toBe(true);
});

test("if de bloque con else y valor faltante", () => {
  const set = parseTemplateSet([
    p("@template T"),
    p("@if {{show}}"),
    p("Sí"),
    p("@else"),
    p("No"),
    p("@endif"),
    p("@endtemplate"),
  ]);
  expect(text(renderTemplate("T", { show: true }, set).blocks[0])).toBe("Sí");
  expect(text(renderTemplate("T", { show: false }, set).blocks[0])).toBe("No");
  expect(text(renderTemplate("T", {}, set).blocks[0])).toBe("No");
});

test("unless de bloque", () => {
  const set = parseTemplateSet([
    p("@template T"),
    p("@unless {{show}}"),
    p("No"),
    p("@endunless"),
    p("@endtemplate"),
  ]);
  expect(renderTemplate("T", { show: true }, set).blocks.length).toBe(0);
  expect(text(renderTemplate("T", { show: false }, set).blocks[0])).toBe("No");
});

test("if de bloque anidado", () => {
  const set = parseTemplateSet([
    p("@template T"),
    p("@if {{a}}"),
    p("A"),
    p("@if {{b}}"),
    p("B"),
    p("@else"),
    p("C"),
    p("@endif"),
    p("@else"),
    p("D"),
    p("@endif"),
    p("@endtemplate"),
  ]);
  expect(text(renderTemplate("T", { a: true, b: true }, set).blocks[0])).toBe("A");
  expect(text(renderTemplate("T", { a: true, b: false }, set).blocks[0])).toBe("A");
  expect(text(renderTemplate("T", { a: true, b: true }, set).blocks[1])).toBe("B");
  expect(text(renderTemplate("T", { a: true, b: false }, set).blocks[1])).toBe("C");
  expect(text(renderTemplate("T", { a: false }, set).blocks[0])).toBe("D");
});

test("if inline sin else", () => {
  const set = parseTemplateSet([p("@template T"), p("Hola @if {{show}}sí@endif."), p("@endtemplate")]);
  expect(text(renderTemplate("T", { show: true }, set).blocks[0])).toBe("Hola sí.");
  expect(text(renderTemplate("T", { show: false }, set).blocks[0])).toBe("Hola.");
});

test("unless inline", () => {
  const set = parseTemplateSet([p("@template T"), p("Hola @unless {{show}}no hay@endunless."), p("@endtemplate")]);
  expect(text(renderTemplate("T", { show: true }, set).blocks[0])).toBe("Hola.");
  expect(text(renderTemplate("T", { show: false }, set).blocks[0])).toBe("Hola no hay.");
});

test("if inline anidado", () => {
  const set = parseTemplateSet([
    p("@template T"),
    p("A@if {{a}}1@if {{b}}2@endif@endif"),
    p("@endtemplate"),
  ]);
  expect(text(renderTemplate("T", { a: true, b: true }, set).blocks[0])).toBe("A12");
  expect(text(renderTemplate("T", { a: true, b: false }, set).blocks[0])).toBe("A1");
  expect(text(renderTemplate("T", { a: false }, set).blocks[0])).toBe("A");
});

test("truthiness del lenguaje de plantillas", () => {
  const set = parseTemplateSet([p("@template T"), p("@if {{v}}T@endif"), p("@endtemplate")]);
  const cases = [
    [[], ""],
    [{}, "T"],
    [0, ""],
    ["0", "T"],
    ["", ""],
    [[1], "T"],
    [false, ""],
    [true, "T"],
    [null, ""],
  ];
  for (const [value, expected] of cases) {
    const blocks = renderTemplate("T", { v: value }, set).blocks;
    const actual = blocks.length ? text(blocks[0]) : "";
    expect(actual, JSON.stringify(value)).toBe(expected);
  }
});

test("@document y @this dentro de foreach", () => {
  const set = parseTemplateSet([
    p("@template T"),
    p("@foreach {{items}}"),
    p("{{@document.title}}/{{@this.name}}"),
    p("@endforeach"),
    p("@endtemplate"),
  ]);
  const { blocks } = renderTemplate("T", { title: "Root", items: [{ name: "A" }, { name: "B" }] }, set);
  expect(text(blocks[0])).toBe("Root/A");
  expect(text(blocks[1])).toBe("Root/B");
});

test("diagnostica plantillas duplicadas", () => {
  const diagnostics = [];
  parseTemplateSet(
    [p("@template T"), p("A"), p("@endtemplate"), p("@template T"), p("B"), p("@endtemplate")],
    diagnostics,
  );
  expect(diagnostics.some((d) => d.code === "DUPLICATE_TEMPLATE")).toBe(true);
});

test("diagnostica un if de bloque sin cierre", () => {
  const diagnostics = [];
  parseTemplateSet([p("@template T"), p("@if {{x}}"), p("A"), p("@endtemplate")], diagnostics);
  expect(diagnostics.some((d) => d.code === "UNCLOSED_IF")).toBe(true);
});

test("diagnostica un cierre de condicional incorrecto", () => {
  const diagnostics = [];
  parseTemplateSet([p("@template T"), p("@if {{x}}"), p("A"), p("@endunless"), p("@endtemplate")], diagnostics);
  expect(diagnostics.some((d) => d.code === "MISMATCHED_END")).toBe(true);
});

test("diagnostica un if inline sin cierre", () => {
  const diagnostics = [];
  parseTemplateSet([p("@template T"), p("Hola @if {{x}}sí"), p("@endtemplate")], diagnostics);
  expect(diagnostics.some((d) => d.code === "UNCLOSED_IF")).toBe(true);
});

test("rechaza @else inline con diagnóstico", () => {
  const diagnostics = [];
  parseTemplateSet([p("@template T"), p("Hola @if {{x}}a@else b@endif"), p("@endtemplate")], diagnostics);
  expect(diagnostics.some((d) => d.code === "INLINE_ELSE")).toBe(true);
});

test("@use sin path pasa el @this actual", () => {
  const set = parseTemplateSet([
    p("@template ITEM"),
    p("{{name}}"),
    p("@endtemplate"),
    p("@template LIST"),
    p("@foreach {{items}}"),
    p("@use ITEM"),
    p("@endforeach"),
    p("@endtemplate"),
  ]);
  const { blocks, diagnostics } = renderTemplate("LIST", { items: [{ name: "A" }, { name: "B" }] }, set);
  expect(diagnostics.length).toBe(0);
  expect(text(blocks[0])).toBe("A");
  expect(text(blocks[1])).toBe("B");
});

test("@index y @number usan el loop más interno", () => {
  const set = parseTemplateSet([
    p("@template T"),
    p("@foreach {{groups}}"),
    p("G{{@number}}/{{@index}}: @foreach {{items}}{{@number}}-{{@index}}={{name}} @endforeach"),
    p("@endforeach"),
    p("@endtemplate"),
  ]);
  const { blocks } = renderTemplate("T", { groups: [{ items: [{ name: "a" }, { name: "b" }] }, { items: [{ name: "c" }] }] }, set);
  expect(text(blocks[0])).toBe("G1/0: 1-0=a 2-1=b ");
  expect(text(blocks[1])).toBe("G2/1: 1-0=c ");
});

test("@unless de bloque con else", () => {
  const set = parseTemplateSet([
    p("@template T"),
    p("@unless {{show}}"),
    p("No"),
    p("@else"),
    p("Sí"),
    p("@endunless"),
    p("@endtemplate"),
  ]);
  expect(text(renderTemplate("T", { show: true }, set).blocks[0])).toBe("Sí");
  expect(text(renderTemplate("T", { show: false }, set).blocks[0])).toBe("No");
});

test("@use sin path pasa el @this como documento", () => {
  const set = parseTemplateSet([
    p("@template ITEM"),
    p("doc={{@document.name}} item={{@this.name}}"),
    p("@endtemplate"),
    p("@template T"),
    p("@foreach {{items}}"),
    p("@use ITEM"),
    p("@endforeach"),
    p("@endtemplate"),
  ]);
  const { blocks, diagnostics } = renderTemplate("T", { items: [{ name: "A" }] }, set);
  expect(diagnostics.length).toBe(0);
  expect(text(blocks[0])).toBe("Doc=A item=A");
});

test("@use con @document pasa la raíz", () => {
  const set = parseTemplateSet([
    p("@template ITEM"),
    p("doc={{@document.title}}"),
    p("@endtemplate"),
    p("@template T"),
    p("@foreach {{items}}"),
    p("@use ITEM {{@document}}"),
    p("@endforeach"),
    p("@endtemplate"),
  ]);
  const { blocks, diagnostics } = renderTemplate("T", { title: "Root", items: [{}] }, set);
  expect(diagnostics.length).toBe(0);
  expect(text(blocks[0])).toBe("Doc=Root");
});

test("@this en la raíz apunta al documento", () => {
  const set = parseTemplateSet([p("@template T"), p("{{@this.name}}"), p("@endtemplate")]);
  expect(text(renderTemplate("T", { name: "Root" }, set).blocks[0])).toBe("Root");
});

test("if externo con foreach e if interno", () => {
  const set = parseTemplateSet([
    p("@template T"),
    p("@if {{show}}"),
    p("@foreach {{items}}"),
    p("@if {{on}}"),
    p("A"),
    p("@else"),
    p("B"),
    p("@endif"),
    p("@endforeach"),
    p("@else"),
    p("C"),
    p("@endif"),
    p("@endtemplate"),
  ]);
  const on = renderTemplate("T", { show: true, items: [{ on: true }, { on: false }] }, set);
  expect(on.blocks.map(text)).toEqual(["A", "B"]);
  const off = renderTemplate("T", { show: false, items: [] }, set);
  expect(off.blocks.map(text)).toEqual(["C"]);
});

test("colapsa espacios largos antes de un punto final sin retroceso", () => {
  const set = parseTemplateSet([p("@template T"), p("{{texto}}"), p("@endtemplate")]);
  const { blocks } = renderTemplate("T", { texto: `hola${" ".repeat(20000)}.` }, set);
  expect(text(blocks[0])).toBe("Hola.");
});
