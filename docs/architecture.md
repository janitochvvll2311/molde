# Arquitectura en 3 niveles

```
tools/cli ───────────────► tools/google-workspace ──► adapters/google-docs ─┐
     │                          (gws, I/O)              (IR <-> requests)    ├─► core
     └──────────────────────► adapters/markdown ────────────────────────────┘
                                   (IR <-> Markdown)
```

## Reglas de dependencia

| Nivel | Puede importar | No puede |
|---|---|---|
| 1. `core` | nada | adaptadores, herramientas, `node:*`, red, `process.env` |
| 2. `adapters/*` | el contrato del `core` | herramientas, `node:fs`, `node:child_process`, red |
| 3. `tools/*` | `core` y `adapters/*` | — (aquí vive el I/O) |

El core no conoce `meta.docs` ni `meta.md`: trata `meta` como opaco y lo arrastra. Cada
adaptador usa su propio namespace. El core tampoco conoce el transporte de Docs.

## IR (contrato entre niveles)

### Bloques

```js
{ type: "heading", level: 1..6, runs, align?, borderBottom?, meta? }
{ type: "paragraph", runs, align?, borderBottom?, meta? }
{ type: "list", kind: "checkbox"|"bullet"|"ordered", start?, items: [{ blocks, checked?, meta? }], meta? }
{ type: "table", columns, rows: [{ cells: [{ blocks, meta? }], meta? }], widthsPt?, meta? }
{ type: "rule", meta? }
{ type: "code", text }                  // solo se conserva como bloque estático
```

### Runs y marcas

```js
run = { text, marks: Mark[], meta? }
Mark = { type: "bold"|"italic"|"underline"|"strike"|"code" }
     | { type: "link", href }
     | { type: "color", value: "#rrggbb" }
     | { type: "fontSize", pt: number }
```

Un salto suave dentro de un párrafo se representa con `\u000b`. Markdown lo exporta como
dos espacios + salto (o `<br>` dentro de tablas); Docs lo importa/exporta en el mismo run.

El core interpreta un subconjunto de marcas inline en los valores de datos (`**negrita**`,
`*itálica*`). Es una política intencional del core, independiente del adaptador: los
adaptadores solo consumen las marcas resultantes. Así los datos JSON pueden dar formato sin
trocear el texto en runs.

### Nodos de plantilla (salida de `parseTemplateSet`)

```js
node.k = "static" | "inline" | "if" | "inlineIf" | "foreach" | "use" | "listFor" | "list" | "table"
```

Contexto de render: `@this` (valor actual), `@this.path`, `@document` (dato raíz),
`@document.path`, `@index` y `@number`. `@if`/`@unless` usan la truthiness del lenguaje:
`false`, `null`, `undefined`, `0`, `""` y `[]` son falsos; el resto es verdadero.

### Set serializado

```json
{ "version": 1, "source": "md|docs", "templates": { "EPIC": Node[] }, "diagnostics": [] }
```

## Sesión de Docs

El adaptador de Google Docs recibe una sesión, no un `documentId`:

```ts
interface DocsSession {
  getDoc(): Doc;
  batchUpdate(requests: object[]): Promise<unknown>;
}
```

`@molde/google-workspace` implementa la sesión sobre el CLI `gws` y
aplica throttling. Esto permite probar el adaptador sin red y publicarlo sin el binario.
Cada llamada a `gws` tiene un timeout (`MOLDE_GWS_TIMEOUT_MS`, 120 s por defecto).

## Publicación

Todo el ciclo usa **Bun**: `bun install`, `bun test`, `bun pm pack` y `bun publish`. No se
necesita Node ni npm.

| Paquete | Contenido | Dependencias | Licencia |
|---|---|---|---|
| `@molde/core` | `src/index.mjs` | ninguna | MIT |
| `@molde/adapter-markdown` | `src/{index,import,export}.mjs` | peer `core` | MIT |
| `@molde/adapter-google-docs` | `src/{index,import,export,find-tab}.mjs` | peer `core` | MIT |
| `@molde/google-workspace` | `src/{index,gws,session,document}.mjs` | adapter Docs | MIT |
| `@molde/cli` | `src/cli.mjs` + bin | core + adaptadores + tool | MIT |

Verificación local:

```bash
bun test
bun publish --recursive --access public --dry-run
cd packages/core && bun pm pack --dry-run
```

`bun publish --recursive` publica en orden de dependencias y omite paquetes privados o
versiones ya publicadas.
