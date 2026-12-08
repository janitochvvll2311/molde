#!/usr/bin/env bun
import pkg from "../package.json";
import { parseTemplateSet, renderTemplate } from "@molde/core";

const [command, ...rest] = process.argv.slice(2);
const opts = {};
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith("--")) {
    opts[rest[i].slice(2)] = rest[i + 1];
    i++;
  }
}

const readText = (file) => Bun.file(file).text();
const readJson = async (file) => JSON.parse(await readText(file));

async function out(payload, file) {
  const json = JSON.stringify(payload, null, 2);
  if (file) await Bun.write(file, json);
  else console.log(json);
}

if (command === "version" || command === "--version" || command === "-v") {
  console.log(`molde ${pkg.version}`);
} else if (command === "import") {
  if (opts.format === "md") {
    if (!opts.file) throw new Error("Falta --file");
    const { importMarkdown } = await import("@molde/adapter-markdown");
    const source = await readText(opts.file);
    const { blocks, diagnostics } = importMarkdown(source);
    const templates = parseTemplateSet(blocks, diagnostics);
    await out({ version: 1, source: "md", file: opts.file, templates, diagnostics }, opts.out);
    console.error(`plantillas: ${Object.keys(templates).join(", ")} · warnings: ${diagnostics.length}`);
  } else {
    if (!opts.doc) throw new Error("Falta --doc");
    const [{ importTab }, { getDoc, findTab }] = await Promise.all([
      import("@molde/adapter-google-docs"),
      import("@molde/google-workspace"),
    ]);
    const tabName = opts.tab ?? "TEMPLATES";
    const meta = opts.meta ? await readJson(opts.meta) : {};
    const doc = getDoc(opts.doc);
    const tab = findTab(doc.tabs, tabName);
    if (!tab) throw new Error(`No encontré la pestaña ${tabName}`);
    const { blocks, diagnostics } = importTab(tab, meta);
    const templates = parseTemplateSet(blocks, diagnostics);
    await out({
      version: 1,
      source: "docs",
      documentId: opts.doc,
      tab: { id: tab.tabProperties.tabId, title: tab.tabProperties.title },
      templates,
      diagnostics,
    }, opts.out);
    console.error(`plantillas: ${Object.keys(templates).join(", ")} · warnings: ${diagnostics.length}`);
  }
} else if (command === "render") {
  if (!opts.templates || !opts.id || !opts.data) throw new Error("Faltan --templates, --id o --data");
  const set = (await readJson(opts.templates)).templates ?? {};
  const data = await readJson(opts.data);
  const { blocks, diagnostics } = renderTemplate(opts.id, data, set);
  if (opts.format === "md") {
    const { exportMarkdown } = await import("@molde/adapter-markdown");
    const { markdown, diagnostics: mdDiags } = exportMarkdown(blocks);
    if (opts.out) await Bun.write(opts.out, markdown);
    else process.stdout.write(markdown);
    const all = [...diagnostics, ...mdDiags];
    console.error(`markdown: ${markdown.length} caracteres · warnings: ${all.length}`);
    for (const d of all) console.error(`  ${d.code} ${d.path ?? ""}`);
  } else {
    await out({ blocks, diagnostics }, opts.out);
    console.error(`bloques: ${blocks.length} · warnings: ${diagnostics.length}`);
  }
} else if (command === "write") {
  if (!opts.doc || !opts.tab || !opts.blocks) throw new Error("Faltan --doc, --tab o --blocks");
  const { writeBlocks } = await import("@molde/google-workspace");
  const { blocks } = await readJson(opts.blocks);
  const result = await writeBlocks(opts.doc, opts.tab, blocks);
  await out(result, opts.out);
  console.error(`bloques escritos: ${result.blocks} · batches: ${result.requests.length}`);
} else if (command === "list") {
  if (!opts.templates) throw new Error("Falta --templates");
  const set = (await readJson(opts.templates)).templates ?? {};
  console.log(Object.keys(set).join("\n"));
} else {
  console.log(`Uso:
  molde import --doc <docId> [--tab TEMPLATES] [--meta meta.json] [--out templates.json]
  molde import --format md --file templates.md [--out templates.json]
  molde list --templates templates.json
  molde render --templates templates.json --id EPIC --data data.json [--out blocks.json]
  molde render --templates templates.json --id EPIC --data data.json --format md [--out epic.md]
  molde write --doc <docId> --tab <tabId> --blocks blocks.json [--out payload.json]
  molde version`);
}
