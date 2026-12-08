import { writeBlocks as writeBlocksWithSession } from "@molde/adapter-google-docs";
import { createGwsSession } from "./session.mjs";

// Fachada de herramienta: une el adaptador (IR -> requests) con el transporte
// (`gws`) para publicar bloques en una pestaña de un documento real.
export async function writeBlocks(documentId, tabId, blocks) {
  return writeBlocksWithSession(createGwsSession(documentId), tabId, blocks);
}
