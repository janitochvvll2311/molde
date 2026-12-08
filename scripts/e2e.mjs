import { importMarkdown } from "../packages/adapters/markdown/src/import.mjs";
import { parseTemplateSet, renderTemplate } from "../packages/core/src/index.mjs";
import { batchUpdate, getDoc, findTab, writeBlocks } from "../packages/tools/google-workspace/src/index.mjs";

const DOC = Bun.env.MOLDE_DOC_ID;
if (!DOC) {
  console.error("Falta MOLDE_DOC_ID (id del documento de Google Docs)");
  process.exit(1);
}

const source = await Bun.file(new URL("../examples/templates.md", import.meta.url)).text();
const data = JSON.parse(await Bun.file(new URL("../examples/proposal.json", import.meta.url)).text()).proposal[0];
const set = parseTemplateSet(importMarkdown(source).blocks, []);
const { blocks } = renderTemplate("EPIC", data, set);

let tabId;
try {
  const TITLE = "__MOLDE_E2E__";
  const add = await batchUpdate(DOC, [{ addDocumentTab: { tabProperties: { title: TITLE } } }]);
  tabId = add.replies[0].addDocumentTab.tabProperties.tabId;
  console.log("tab creada", tabId);

  const result = await writeBlocks(DOC, tabId, blocks);
  console.log("batches", result.requests.length);

  const doc = getDoc(DOC);
  const tab = findTab(doc.tabs, tabId);
  const text = (tab.documentTab.body.content ?? [])
    .filter((e) => e.paragraph)
    .map((e) => (e.paragraph.elements ?? []).map((x) => x.textRun?.content ?? "").join(""))
    .join("");
  console.log(text.slice(0, 900));

  for (const el of tab.documentTab.body.content ?? []) {
    if (!el.table) continue;
    for (const row of el.table.tableRows) {
      console.log(
        "  " +
          row.tableCells
            .map((c) => (c.content[0].paragraph?.elements ?? []).map((x) => x.textRun?.content ?? "").join("").trim())
            .join(" | "),
      );
    }
  }
} finally {
  if (tabId) {
    await batchUpdate(DOC, [{ deleteTab: { tabId } }]);
    console.log("tab borrada");
  }
}
