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

test("version", () => {
  const result = run("version");
  expect(result.code).toBe(0);
  expect(result.out).toContain("molde 0.1.0");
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
