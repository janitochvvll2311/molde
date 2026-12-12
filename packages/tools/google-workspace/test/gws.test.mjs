import { afterAll, expect, test } from "bun:test";
import { batchUpdate, getDoc, gwsCall, gwsTimeoutMs } from "../src/gws.mjs";

const base = `${(Bun.env.TMPDIR ?? "/tmp").replace(/\/$/, "")}/molde-gws-${process.pid}`;
const originalPath = Bun.env.PATH;
let counter = 0;

async function fakeGws(script) {
  const dir = `${base}-${counter++}`;
  Bun.spawnSync(["mkdir", "-p", dir]);
  const file = `${dir}/gws`;
  await Bun.write(file, script);
  Bun.spawnSync(["chmod", "755", file]);
  return { dir, env: { ...Bun.env, PATH: `${dir}:${originalPath}` } };
}

afterAll(() => {
  Bun.spawnSync(["sh", "-c", `rm -rf "${base}"-*`]);
});

test("ejecuta gws y parsea JSON", async () => {
  const { env } = await fakeGws("#!/bin/sh\nprintf '{\"ok\":true}'\n");
  expect(gwsCall("docs", "documents", "get", null, null, { env })).toEqual({ ok: true });
});

test("propaga stderr y código de salida", async () => {
  const { env } = await fakeGws("#!/bin/sh\nprintf 'boom\\n' >&2\nexit 3\n");
  expect(() => gwsCall("docs", "documents", "get", null, null, { env })).toThrow("boom");
});

test("corta un gws colgado por timeout", async () => {
  const { env } = await fakeGws("#!/bin/sh\nexec sleep 5\n");
  expect(() => gwsCall("docs", "documents", "get", null, null, { env, timeoutMs: 100 })).toThrow(/timeout/);
});

test("gwsTimeoutMs lee el entorno y usa defaults válidos", () => {
  expect(gwsTimeoutMs({})).toBe(120_000);
  expect(gwsTimeoutMs({ MOLDE_GWS_TIMEOUT_MS: "250" })).toBe(250);
  expect(gwsTimeoutMs({ MOLDE_GWS_TIMEOUT_MS: "0" })).toBe(120_000);
  expect(gwsTimeoutMs({ MOLDE_GWS_TIMEOUT_MS: "nope" })).toBe(120_000);
});

test("getDoc y batchUpdate usan el runner inyectado", async () => {
  const { env } = await fakeGws("#!/bin/sh\nprintf '{\"ok\":true}'\n");
  expect(getDoc("doc-1", { env })).toEqual({ ok: true });
  expect(batchUpdate("doc-1", [], { env })).toEqual({ ok: true });
});

test("devuelve null si gws no imprime nada", async () => {
  const { env } = await fakeGws("#!/bin/sh\nexit 0\n");
  expect(gwsCall("docs", "documents", "get", null, null, { env })).toBeNull();
});

test("reporta un gws no disponible", () => {
  const env = { ...Bun.env, PATH: "/nonexistent" };
  expect(() => gwsCall("docs", "documents", "get", null, null, { env })).toThrow();
});
