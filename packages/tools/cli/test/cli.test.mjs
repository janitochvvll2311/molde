import { test, expect } from "bun:test";

const root = new URL("../../../../", import.meta.url).pathname;
const cli = new URL("../src/cli.mjs", import.meta.url).pathname;
const base = (Bun.env.TMPDIR ?? "/tmp").replace(/\/$/, "");
const suffix = process.pid;
const templates = `${base}/molde-cli-templates-${suffix}.json`;
const epic = `${base}/molde-cli-epic-${suffix}.md`;

function run(...args) {
  const proc = Bun.spawnSync([process.execPath, cli, ...args], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    code: proc.exitCode,
    out: proc.stdout.toString(),
    err: proc.stderr.toString(),
  };
}

test("version", async () => {
  const pkg = await Bun.file(`${root}packages/tools/cli/package.json`).json();
  const result = run("version");
  expect(result.code).toBe(0);
  expect(result.out).toContain(`molde ${pkg.version}`);
});

test("help global y por comando", () => {
  const global = run("--help");
  expect(global.code).toBe(0);
  expect(global.out).toContain("Uso:");

  const command = run("import", "--help");
  expect(command.code).toBe(0);
  expect(command.out).toContain("Uso:");
});

test("comando desconocido devuelve código 1", () => {
  const result = run("nope");
  expect(result.code).toBe(1);
  expect(result.err).toContain("Comando desconocido");
});

test("formato desconocido devuelve código 1", () => {
  const result = run("render", "--templates", "x", "--id", "T", "--data", "y", "--format", "xml");
  expect(result.code).toBe(1);
  expect(result.err).toContain("Formato no soportado");
});

test("import md, list y render md", async () => {
  const imported = run("import", "--format", "md", "--file", "examples/templates.md", "--out", templates);
  expect(imported.code).toBe(0);

  const listed = run("list", "--templates", templates);
  expect(listed.code).toBe(0);
  expect(listed.out).toContain("EPIC");
  expect(listed.out).toContain("STORY");

  const rendered = run("render", "--templates", templates, "--id", "EPIC", "--data", "examples/epic.json", "--format", "md", "--out", epic);
  expect(rendered.code).toBe(0);
  const markdown = await Bun.file(epic).text();
  expect(markdown).toContain("# 26.12.01-E1 Beta del portal de clientes");

  Bun.spawnSync(["rm", "-f", templates, epic]);
});

test("rechaza templates inválidos con contexto", async () => {
  const file = `${base}/molde-cli-invalid-${suffix}.json`;
  await Bun.write(file, "{not json");
  const broken = run("list", "--templates", file);
  expect(broken.code).toBe(1);
  expect(broken.err).toContain("templates inválido");

  await Bun.write(file, '{"foo":[]}');
  const missing = run("list", "--templates", file);
  expect(missing.code).toBe(1);
  expect(missing.err).toContain("falta el objeto .templates");

  await Bun.write(file, '{"templates":{"T":{}}}');
  const shape = run("list", "--templates", file);
  expect(shape.code).toBe(1);
  expect(shape.err).toContain("debe ser un arreglo");

  Bun.spawnSync(["rm", "-f", file]);
});

test("rechaza blocks inválidos en write", async () => {
  const file = `${base}/molde-cli-blocks-${suffix}.json`;
  await Bun.write(file, '{"foo":[]}');
  const result = run("write", "--doc", "x", "--tab", "y", "--blocks", file);
  expect(result.code).toBe(1);
  expect(result.err).toContain("falta el arreglo .blocks");
  Bun.spawnSync(["rm", "-f", file]);
});
