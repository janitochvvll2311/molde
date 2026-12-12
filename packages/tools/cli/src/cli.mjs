#!/usr/bin/env bun
import pkg from "../package.json";
import { parseTemplateSet, renderTemplate } from "@molde/core";

const HELP = `Uso:
  molde import --doc <docId> [--tab TEMPLATES] [--meta meta.json] [--out templates.json]
  molde import --format md --file templates.md [--out templates.json]
  molde list --templates templates.json
  molde render --templates templates.json --id EPIC --data data.json [--out blocks.json]
  molde render --templates templates.json --id EPIC --data data.json --format md [--out epic.md]
  molde write --doc <docId> --tab <tabId> --blocks blocks.json [--out payload.json]
  molde version`;

const [command, ...rest] = process.argv.slice(2);
const opts = {};
for (let i = 0; i < rest.length; i++) {
  const arg = rest[i];
  if (!arg.startsWith("--")) continue;
  const eq = arg.indexOf("=");
  if (eq >= 0) {
    opts[arg.slice(2, eq)] = arg.slice(eq + 1);
    continue;
  }
  const key = arg.slice(2);
  const next = rest[i + 1];
  if (next !== undefined && !next.startsWith("--")) {
    opts[key] = next;
    i++;
  } else {
    opts[key] = true;
  }
}

const has = (key) => typeof opts[key] === "string";
const need = (key) => {
  if (!has(key)) throw new Error(`Falta valor para --${key}`);
  return opts[key];
};
const optional = (key) => (opts[key] === undefined ? undefined : need(key));
const formatOf = () => {
  if (opts.format === undefined) return undefined;
  const format = need("format");
  if (format !== "md") throw new Error(`Formato no soportado: ${format}`);
  return format;
};

const readText = async (file, label = "archivo") => {
  try {
    return await Bun.file(file).text();
  } catch (error) {
    throw new Error(`No pude leer ${label} (${file}): ${error.message}`);
  }
};

const readJson = async (file, label = "JSON") => {
  const text = await readText(file, label);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${label} inválido (${file}): ${error.message}`);
  }
};

const readTemplates = async (file) => {
  const value = await readJson(file, "templates");
  const set = value?.templates;
  if (!set || typeof set !== "object" || Array.isArray(set)) {
    throw new Error(`templates inválido (${file}): falta el objeto .templates`);
  }
  for (const [id, nodes] of Object.entries(set)) {
    if (!Array.isArray(nodes)) throw new Error(`templates inválido (${file}): ${id} debe ser un arreglo`);
  }
  return set;
};

const readMeta = async (file) => {
  const value = await readJson(file, "meta");
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`meta inválido (${file}): se esperaba un objeto`);
  }
  return value;
};

const readBlocks = async (file) => {
  const value = await readJson(file, "blocks");
  if (!Array.isArray(value?.blocks)) {
    throw new Error(`blocks inválido (${file}): falta el arreglo .blocks`);
  }
  return value.blocks;
};

async function out(payload, file) {
  const json = JSON.stringify(payload, null, 2);
  if (file) await Bun.write(file, json + "\n");
  else console.log(json);
}

async function main() {
  if (!command) {
    console.log(HELP);
    return;
  }
  if (command === "help" || command === "--help" || command === "-h" || opts.help === true) {
    console.log(HELP);
    return;
  }
  if (command === "version" || command === "--version" || command === "-v" || opts.version === true) {
    console.log(`molde ${pkg.version}`);
    return;
  }

  if (command === "import") {
    const format = formatOf();
    if (format === "md") {
      const file = need("file");
      const outFile = optional("out");
      const { importMarkdown } = await import("@molde/adapter-markdown");
      const source = await readText(file, "template Markdown");
      const { blocks, diagnostics } = importMarkdown(source);
      const templates = parseTemplateSet(blocks, diagnostics);
      await out({ version: 1, source: "md", file, templates, diagnostics }, outFile);
      console.error(`plantillas: ${Object.keys(templates).join(", ")} · warnings: ${diagnostics.length}`);
    } else {
      const docId = need("doc");
      const tabName = opts.tab === undefined ? "TEMPLATES" : need("tab");
      const metaFile = optional("meta");
      const outFile = optional("out");
      const [{ importTab }, { getDoc, findTab }] = await Promise.all([
        import("@molde/adapter-google-docs"),
        import("@molde/google-workspace"),
      ]);
      const meta = metaFile ? await readMeta(metaFile) : {};
      const doc = getDoc(docId);
      const tab = findTab(doc.tabs, tabName);
      if (!tab) throw new Error(`No encontré la pestaña ${tabName}`);
      const { blocks, diagnostics } = importTab(tab, meta);
      const templates = parseTemplateSet(blocks, diagnostics);
      await out({
        version: 1,
        source: "docs",
        documentId: docId,
        tab: { id: tab.tabProperties.tabId, title: tab.tabProperties.title },
        templates,
        diagnostics,
      }, outFile);
      console.error(`plantillas: ${Object.keys(templates).join(", ")} · warnings: ${diagnostics.length}`);
    }
    return;
  }

  if (command === "render") {
    const templatesFile = need("templates");
    const id = need("id");
    const dataFile = need("data");
    const format = formatOf();
    const outFile = optional("out");
    const set = await readTemplates(templatesFile);
    const data = await readJson(dataFile, "data");
    const { blocks, diagnostics } = renderTemplate(id, data, set);
    if (format === "md") {
      const { exportMarkdown } = await import("@molde/adapter-markdown");
      const { markdown, diagnostics: mdDiags } = exportMarkdown(blocks);
      if (outFile) await Bun.write(outFile, markdown);
      else process.stdout.write(markdown);
      const all = [...diagnostics, ...mdDiags];
      console.error(`markdown: ${markdown.length} caracteres · warnings: ${all.length}`);
      for (const d of all) console.error(`  ${d.code} ${d.path ?? ""}`);
    } else {
      await out({ blocks, diagnostics }, outFile);
      console.error(`bloques: ${blocks.length} · warnings: ${diagnostics.length}`);
    }
    return;
  }

  if (command === "write") {
    const docId = need("doc");
    const tabId = need("tab");
    const blocksFile = need("blocks");
    const outFile = optional("out");
    const { writeBlocks } = await import("@molde/google-workspace");
    const blocks = await readBlocks(blocksFile);
    const result = await writeBlocks(docId, tabId, blocks);
    await out(result, outFile);
    console.error(`bloques escritos: ${result.blocks} · batches: ${result.requests.length}`);
    return;
  }

  if (command === "list") {
    const templatesFile = need("templates");
    const set = await readTemplates(templatesFile);
    console.log(Object.keys(set).join("\n"));
    return;
  }

  console.error(`Comando desconocido: ${command}`);
  console.log(HELP);
  process.exit(1);
}

main().catch((error) => {
  console.error(`molde: ${error.message}`);
  process.exit(1);
});
