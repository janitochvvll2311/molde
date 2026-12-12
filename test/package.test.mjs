import { afterAll, expect, test } from "bun:test";

const root = new URL("..", import.meta.url).pathname;
const base = `${(Bun.env.TMPDIR ?? "/tmp").replace(/\/$/, "")}/molde-package-test-${process.pid}`;
const tar = Bun.which("tar");

const packages = [
  {
    dir: "packages/core",
    slug: "core",
    required: ["package/src/index.mjs"],
  },
  {
    dir: "packages/adapters/markdown",
    slug: "adapter-markdown",
    required: ["package/src/index.mjs", "package/src/import.mjs", "package/src/export.mjs"],
  },
  {
    dir: "packages/adapters/google-docs",
    slug: "adapter-google-docs",
    required: [
      "package/src/index.mjs",
      "package/src/import.mjs",
      "package/src/export.mjs",
      "package/src/find-tab.mjs",
    ],
  },
  {
    dir: "packages/tools/google-workspace",
    slug: "google-workspace",
    required: [
      "package/src/index.mjs",
      "package/src/gws.mjs",
      "package/src/session.mjs",
      "package/src/document.mjs",
    ],
  },
  {
    dir: "packages/tools/cli",
    slug: "cli",
    required: ["package/src/cli.mjs"],
  },
];

function run(args, cwd = root) {
  return Bun.spawnSync(args, { cwd, stdout: "pipe", stderr: "pipe", env: Bun.env });
}

async function pack(pkg) {
  const dir = `${base}/${pkg.slug}`;
  run(["mkdir", "-p", dir]);
  const proc = run([process.execPath, "pm", "pack", "--destination", dir, "--quiet"], `${root}/${pkg.dir}`);
  if (proc.exitCode !== 0) throw new Error(proc.stderr.toString());
  const tgz = Array.from(new Bun.Glob("*.tgz").scanSync(dir))[0];
  if (!tgz) throw new Error(`no se generó tarball para ${pkg.dir}`);
  return `${dir}/${tgz}`;
}

function entries(tgz) {
  const proc = run(["tar", "-tzf", tgz]);
  if (proc.exitCode !== 0) throw new Error(proc.stderr.toString());
  return proc.stdout.toString().trim().split("\n");
}

function manifest(tgz) {
  const proc = run(["tar", "-xOzf", tgz, "package/package.json"]);
  if (proc.exitCode !== 0) throw new Error(proc.stderr.toString());
  return JSON.parse(proc.stdout.toString());
}

afterAll(() => {
  Bun.spawnSync(["rm", "-rf", base]);
});

test.skipIf(!tar)("los paquetes publicables contienen solo lo esperado", async () => {
  const secret = /(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|npm_[A-Za-z0-9]{10,}|BEGIN [A-Z ]*PRIVATE KEY)/;

  for (const pkg of packages) {
    const tgz = await pack(pkg);
    const files = entries(tgz);
    const source = await Bun.file(`${root}/${pkg.dir}/package.json`).json();
    const published = manifest(tgz);

    expect(published.name).toBe(source.name);
    expect(published.version).toBe(source.version);
    expect(published.license).toBe("MIT");

    for (const required of ["package/package.json", "package/LICENSE", "package/README.md", ...pkg.required]) {
      expect(files).toContain(required);
    }

    expect(files.some((file) => file.startsWith("package/test/"))).toBe(false);
    expect(files.some((file) => file.startsWith("package/examples/"))).toBe(false);
    expect(files.some((file) => file.startsWith("package/node_modules/"))).toBe(false);
    expect(files.some((file) => file.startsWith("package/scripts/"))).toBe(false);
    expect(files.some((file) => /(^|\/)\.env(\.|$)/.test(file))).toBe(false);

    const extract = `${base}/${pkg.slug}-extract`;
    run(["mkdir", "-p", extract]);
    const un = run(["tar", "-xzf", tgz, "-C", extract]);
    expect(un.exitCode).toBe(0);
    for (const file of new Bun.Glob("**/*").scanSync({ cwd: extract, onlyFiles: true })) {
      const text = await Bun.file(`${extract}/${file}`).text();
      expect(secret.test(text)).toBe(false);
    }
  }
});
