# @molde/adapter-google-docs

Nivel 2: adaptador Google Docs ↔ IR. **No incluye transporte**: el export recibe una
sesión inyectada.

```js
import { importTab, findTab, writeBlocks } from "@molde/adapter-google-docs";

const { blocks } = importTab(tab, { listKinds, namedStyles, tableWidths });
await writeBlocks(session, tabId, blocks);
```

La sesión debe cumplir:

```ts
interface DocsSession {
  getDoc(): Doc;
  batchUpdate(requests: object[]): Promise<unknown>;
}
```

Ventajas del contrato: el adaptador se puede probar con una sesión falsa, sin red ni el
binario `gws`. Para la implementación real, usar
`@molde/google-workspace`.

Limitaciones: la importación de listas de Docs no conserva la anidación, y la exportación
no reconstruye listas anidadas ni bloques `code`.

Requiere `@molde/core` como peer dependency (contrato del IR).

Licencia: MIT.
