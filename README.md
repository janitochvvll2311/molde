# Molde

Motor de plantillas **headless** organizado en tres niveles: un **core** agnóstico del
proveedor, **adaptadores** de entrada/salida que traducen entre formatos y el IR, y
**herramientas** que se encargan del transporte y de publicar/extraer contenido real.

El core no depende de ningún proveedor ni hace I/O. Cada adaptador y cada herramienta se
publica como paquete independiente, y solo se instala el que se necesite.

Requiere **Bun ≥ 1.4** para runtime, tests y publicación. Los paquetes son **Bun-only**.

## Paquetes

| Nivel | Paquete | Responsabilidad | Depende de | Licencia |
|---|---|---|---|---|
| 1 | `@molde/core` | Parser, renderer e IR. Sin imports ni I/O | — | MIT |
| 2 | `@molde/adapter-markdown` | Markdown ↔ IR (`importMarkdown`, `exportMarkdown`) | contrato del core | MIT |
| 2 | `@molde/adapter-google-docs` | Docs ↔ IR (`importTab`, `writeBlocks(session, …)`) | contrato del core | MIT |
| 3 | `@molde/google-workspace` | Transporte `gws` + sesión de escritura | adaptador Google Docs | MIT |
| 3 | `@molde/cli` | CLI `import` / `list` / `render` / `write` | core + adaptadores + tool | MIT |

El adaptador de Google Docs **no conoce el transporte**: recibe una sesión con la forma
`{ getDoc(), batchUpdate(requests) }`. La herramienta `google-workspace` implementa esa
sesión sobre el CLI `gws` y aplica el throttling.

Ver `docs/architecture.md` para las reglas de dependencia, el contrato del IR y la sesión.

## Estructura

```
packages/
  core/                         parser + renderer + IR (agnóstico)
  adapters/
    markdown/                   Markdown <-> IR
    google-docs/                Docs <-> IR (import puro + export sobre sesión)
  tools/
    google-workspace/           sesión y llamadas a Google Workspace vía gws
    cli/                        import / list / render / write
examples/
  templates.md                  template EPIC/STORY de ejemplo
  proposal.json                 datos de ejemplo con varios epics
  epic.json                     datos de un epic para renderizar EPIC
  meta.json                     listKinds de ejemplo (IDs ficticios)
  README.md                     guía de los ejemplos
docs/
  architecture.md               niveles, contrato del IR y sesión de Docs
  md-backend-plan.md            diseño del backend Markdown
scripts/
  e2e.mjs                       smoke test contra Google Docs (requiere MOLDE_DOC_ID)
```

## Instalación

Solo core + Markdown:

```bash
bun add @molde/core @molde/adapter-markdown
```

Core + Google Docs (requiere el binario `gws` para el transporte):

```bash
bun add @molde/core @molde/adapter-google-docs @molde/google-workspace
```

## Uso programático

```js
import { parseTemplateSet, renderTemplate } from "@molde/core";
import { importMarkdown, exportMarkdown } from "@molde/adapter-markdown";

const { blocks, diagnostics } = importMarkdown(markdownSource);
const set = parseTemplateSet(blocks, diagnostics);
const rendered = renderTemplate("EPIC", data, set);
const { markdown } = exportMarkdown(rendered.blocks);
```

Para Docs, el adaptador recibe la sesión (nivel 2) o se usa la fachada de la herramienta
(nivel 3):

```js
import { writeBlocks } from "@molde/google-workspace";
await writeBlocks(docId, tabId, blocks);
```

## CLI

```bash
bun run cli import --doc <docId> --tab TEMPLATES --meta examples/meta.json --out examples/templates.json
bun run cli list --templates examples/templates.json
bun run cli render --templates examples/templates.json --id EPIC --data examples/epic.json --out examples/blocks.json
```

Backend Markdown:

```bash
bun run cli import --format md --file examples/templates.md --out examples/templates.md.json
bun run cli render --templates examples/templates.md.json --id EPIC --data examples/epic.json --format md --out examples/epic.md
```

Escribir el resultado en una pestaña (devuelve el payload de requests usado):

```bash
bun run cli write --doc <docId> --tab <tabId> --blocks examples/blocks.json --out examples/payload.json
```

Instalado como paquete, el comando es `molde` (equivale a los ejemplos anteriores).
`molde version` muestra la versión y `molde help` la ayuda.

## Sintaxis

```
@template EPIC
# {{timestamp:format YYYY.MM.DD}}-{{number}} {{title}}
## Definition
| Business Goal | {{goal:What is the main objective?}} |
...
@foreach {{metrics}}
- [ ] {{description}}
@endforeach
...
@endtemplate
```

- `@template ID` … `@endtemplate` (también se acepta `@start ID` … `@end ID`).
- `@foreach {{path}}` … `@endforeach`, de bloque o inline.
- `@if {{path}}` … `@else` … `@endif` (bloque) e `@if {{path}}` … `@endif` inline.
- `@unless {{path}}` … `@endunless` (bloque o inline). `@else` inline no está permitido.
- Las directivas `@…` ocupan su propia línea y no necesitan línea en blanco alrededor.
- `{{path}}`, `{{path:default}}`, `{{path:format YYYY.MM.DD}}`.
- `@use ID` (pasa el `@this` actual como documento de la plantilla invocada) y `@use ID {{path}}` (pasa el valor resuelto). La plantilla invocada no ve el documento del llamador; para pasar la raíz usa `@use ID {{@document}}`.
- Filas de tabla: `@foreach` en una fila y `@endforeach` en otra; las filas intermedias se repiten.
- Variables especiales: `{{this}}`, `{{@this}}`, `{{@this.path}}`, `{{@document.path}}`, `{{@index}}`, `{{@number}}`.
- Truthiness de `@if`/`@unless`: `false`, `null`, `undefined`, `0`, `""` y `[]` son falsos; el resto es verdadero (un objeto vacío es verdadero).
- Default faltante: warning + texto default.
- `@@` escapa una arroba literal (`@@foreach` → `@foreach`, no itera).
- Los valores de datos se interpretan como Markdown inline: `**negrita**`, `*itálica*`, `~~tachado~~`, `` `código` ``, `[texto](url)` y `<u>subrayado</u>`.
- Normalización al renderizar: mayúscula inicial (si el párrafo empieza en minúscula) y sin puntos repetidos al final.
- El formato efectivo (estilo con nombre + directo) se resuelve contra los estilos de la propia pestaña del template.

## Pruebas

```bash
bun test
```

Cubre core (foreach inline/anidado/de bloque, condicionales, listas, tablas, `@use`, fechas,
defaults y marcas), importación de Docs (anchos, estilos, listas), backend Markdown (import,
render, round-trip) y el exportador de Docs con una sesión falsa, sin red.

## Publicación

La vía recomendada es **Trusted Publishing (OIDC)**, sin tokens de larga duración. El
workflow `Publish` (`.github/workflows/publish.yml`) usa `npm publish` únicamente como
cliente de publicación; el proyecto sigue siendo Bun-only.

Configura una vez el publisher de cada paquete en npmjs.com con organización/usuario
`janitochvvll2311`, repositorio `molde` y workflow `publish.yml`; o desde una terminal
autenticada:

```bash
for p in core adapter-markdown adapter-google-docs google-workspace cli; do
  npm trust github "@molde/$p" --file publish.yml --repo janitochvvll2311/molde --allow-publish
done
```

Después ejecuta el workflow **Publish** desde GitHub Actions.

Publicación local (requiere OTP o un token con bypass 2FA):

```bash
bun install
bun test
bun publish --recursive --access public --dry-run
bun publish --recursive --access public
```

`bun publish --recursive` publica en orden de dependencias y omite el root privado y las
versiones ya publicadas. La autenticación se toma de `NPM_CONFIG_TOKEN` o de un `.npmrc`
con `_authToken`.

## Contribuir

Lee `CONTRIBUTING.md`. Para reportar vulnerabilidades, usa `SECURITY.md` y no abras un
issue público.

## Changelog

Las notas de cada versión están en `CHANGELOG.md` y en las releases de GitHub.

## Licencia

Todos los paquetes usan **MIT**. Cada paquete incluye su propio `LICENSE`.

## Limitaciones conocidas (v1)

- Los tipos de lista no se pueden leer del API de Docs: se pasan por `meta.json` (`listKinds`).
- El ancho de columnas sí se lee del documento; `meta.tableWidths` solo es un override.
- `tableHeader` es de solo lectura en el API: no se puede replicar la repetición de encabezados.
- Docs importa las listas consecutivas como una lista plana; la anidación no se conserva.
- Docs export no reconstruye listas anidadas ni escribe bloques `code`.
- No hay columnas dinámicas ni celdas combinadas.
- No hay tablas anidadas dentro de celdas.
- La herramienta de Docs escribe secuencialmente y consulta el documento después de crear
  cada tabla para resolver índices de celdas.
