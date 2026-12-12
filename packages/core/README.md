# @molde/core

Nivel 1: motor headless de plantillas. Parser, renderer e IR agnóstico del proveedor.
Sin dependencias, sin I/O y sin APIs de plataforma.

```js
import { parseTemplateSet, renderTemplate, diag } from "@molde/core";

const templates = parseTemplateSet(blocks, diagnostics);
const { blocks: rendered, diagnostics } = renderTemplate("EPIC", data, templates);
```

## API

| Export | Descripción |
|---|---|
| `parseTemplateSet(blocks, diagnostics?)` | Convierte bloques del IR en un set de plantillas |
| `renderTemplate(id, data, templates, options?)` | Renderiza una plantilla contra `data` |
| `diag(code, message, extra?)` | Crea un diagnóstico uniforme |

## Lenguaje

- `@foreach {{path}}` … `@endforeach`.
- `@if {{path}}` … `@else` … `@endif` y `@unless {{path}}` … `@endunless`.
- `@use ID` y `@use ID {{path}}`: la plantilla invocada recibe ese valor como `@document` y `@this`; no ve el documento del llamador.
- `{{path}}`, `{{path:default}}`, `{{path:format YYYY.MM.DD}}`.
- Contexto: `{{@this.path}}`, `{{@document.path}}`, `{{@index}}`, `{{@number}}`.

Truthiness de los condicionales: `false`, `null`, `undefined`, `0`, `""` y `[]` son
falsos; el resto es verdadero. Un objeto vacío es verdadero.

## IR

El core intercambia bloques con los adaptadores. `meta` es opaco para el core; cada
adaptador usa su propio namespace (`meta.docs`, `meta.md`). Los saltos suaves dentro de un
párrafo se representan con `\u000b`.

Licencia: MIT.
