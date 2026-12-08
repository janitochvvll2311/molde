# @molde/adapter-markdown

Nivel 2: adaptador Markdown ↔ IR. No hace I/O ni conoce el transporte.

```js
import { importMarkdown, exportMarkdown } from "@molde/adapter-markdown";

const { blocks, diagnostics } = importMarkdown(markdownSource);
const { markdown, diagnostics } = exportMarkdown(renderedBlocks);
```

Soporta headings, párrafos con saltos suaves, listas (checkbox/bullet/ordered, incluidas
anidadas), tablas GFM, reglas, inline completo (`**`, `*`, `~~`, `` ` ``, links, `<u>`) y
escapes. Las directivas (`@template`, `@foreach`, `@use`) y los placeholders `{{…}}` se
conservan como texto para que los procese el core.

Requiere `@molde/core` como peer dependency (contrato del IR).

Licencia: MIT.
