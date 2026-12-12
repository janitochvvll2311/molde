# @molde/google-workspace

Nivel 3: herramienta de extracción/publicación sobre Google Docs. Implementa la sesión que
consume el adaptador de Google Docs usando el CLI **`gws`**.

```js
import { createGwsSession, getDoc, findTab, writeBlocks } from "@molde/google-workspace";

const session = createGwsSession(docId);
const tab = findTab(getDoc(docId).tabs, "TEMPLATES");
await writeBlocks(docId, tabId, blocks); // fachada: sesión + adaptador
```

`createGwsSession(documentId, { throttleMs = 1200 })` aplica throttling después de cada
`batchUpdate`. Requiere el binario `gws` disponible en `PATH` y autenticado.

Cada llamada a `gws` tiene un timeout configurable con `MOLDE_GWS_TIMEOUT_MS`
(por defecto `120000` ms). Un proceso colgado se corta y se reporta como
`gws terminó por timeout de …ms`.

Incluye `writeBlocks(documentId, tabId, blocks)` como fachada de conveniencia; el adaptador
puro sigue disponible en `@molde/adapter-google-docs`.

Licencia: MIT.
