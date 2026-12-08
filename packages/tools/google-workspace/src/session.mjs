import { gwsCall } from "./gws.mjs";

// Sesión de Google Docs sobre el CLI `gws`.
// El adaptador de Google Docs solo conoce esta interfaz:
//   { getDoc(): Doc, batchUpdate(requests): Promise }
export function createGwsSession(documentId, options = {}) {
  const throttleMs = options.throttleMs ?? 1200;

  return {
    documentId,
    getDoc() {
      return gwsCall("docs", "documents", "get", { documentId, includeTabsContent: true });
    },
    async batchUpdate(requests) {
      const result = gwsCall("docs", "documents", "batchUpdate", { documentId }, { requests });
      if (throttleMs > 0) await Bun.sleep(throttleMs);
      return result;
    },
  };
}

export const createSession = createGwsSession;
