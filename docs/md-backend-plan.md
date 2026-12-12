# Backend Markdown — plan de implementación

Objetivo: usar el mismo motor (IR + `parseTemplateSet` + `renderTemplate`) con plantillas
en Markdown, sin tocar el core ni el adaptador de Google Docs.

```
template.md ──md-import──► IR ──core──► IR renderizado ──md-export──► out.md
template tab ─docs-import─► IR ──core──► IR renderizado ─docs-export─► Docs
```

## 1. Archivos

| Archivo | Responsabilidad |
|---|---|
| `packages/adapters/markdown/src/import.mjs` | Markdown → IR (`importMarkdown(text)`), con `diagnostics` |
| `packages/adapters/markdown/src/export.mjs` | IR → Markdown (`exportMarkdown(blocks)`), con `diagnostics` |
| `packages/tools/cli/src/cli.mjs` | `--format md` en `import` y `render`; `--file` / `--out` |
| `packages/adapters/markdown/test/md.test.mjs` | import, render y round-trip |
| `examples/templates.md` | fixture con el template de ejemplo |

El core no cambia: ya es agnóstico y solo manipula bloques/runs. Los saltos suaves se
representan con `\u000b` (igual que en Docs), así ambos backends comparten IR.

## 2. Importación Markdown → IR

### 2.1 Bloques (nivel línea)

| Markdown | IR |
|---|---|
| `# …` … `###### …` | `{type:"heading", level, runs}` |
| párrafo | `{type:"paragraph", runs}` |
| `- [ ]` / `- [x]` | `{type:"list", kind:"checkbox", items:[{checked}]}` |
| `- ` / `* ` / `+ ` | `{type:"list", kind:"bullet"}` |
| `1.` / `1)` | `{type:"list", kind:"ordered", start}` |
| `\| a \| b \|` + `\| :--- \| ---: \|` | `{type:"table", columns, rows, meta:{md:{align}}}` |
| `---`, `***`, `___` (solos) | `{type:"rule"}` |
| ```` ``` ```` | `{type:"code", text}` (v1: bloque literal) |
| línea en blanco | separador de bloques |

Los separadores de tabla (`\| :---- \| :---- \|`) **no** son filas: solo definen alineación
y se guardan en `meta.md.align` para reexportar igual.

### 2.2 Líneas de continuación y saltos suaves

- Dos o más espacios al final de línea + salto ⇒ **salto suave** (`\u000b`) dentro del
  mismo párrafo. Es el caso de `**Story …**  ⏎  {{description…}}`.
- Dentro de un ítem de lista, las líneas siguientes con indentación (≥2 espacios) se
  anexan al mismo ítem; no crean un párrafo nuevo.
- Un ítem de lista puede contener varios bloques (`item.blocks`), pero para este template
  es un solo párrafo con salto suave.

### 2.3 Inline

- `**texto**` → `{type:"bold"}`
- `*texto*` / `_texto_` → `{type:"italic"}`
- `***texto***` → bold + italic
- `~~texto~~` → `{type:"strike"}`
- `` `texto` `` → `{type:"code"}`
- `[texto](url)` → `{type:"link", href}`
- `<u>texto</u>` → `{type:"underline"}` (para round-trip)
- Escapes `\*`, `\_`, `\|`, `\-`, `\\` → carácter literal (el template usa `\-`).
- `@@` → `@` literal: el par se ignora al buscar directivas y se desescapa en el render
  (`@@foreach` produce `@foreach`, no itera). Aplica al texto del template y a los
  defaults; **no** se aplica a los valores de datos.
- Los placeholders `{{…}}` y directivas `@foreach`, `@endforeach`, `@use`,
  `@template`, `@endtemplate` se conservan como texto normal para que el core los procese.

### 2.4 Reglas de bloque del template

- `@template EPIC` y `@endtemplate` son párrafos propios.
- Las líneas que empiezan con una directiva (`@if`, `@else`, `@endif`, `@foreach`,
  `@use`, etc.) también son bloques propios: no requieren línea en blanco.
- Entre `@foreach` y la lista puede haber línea en blanco: no afecta.
- La lista de un solo bloque dentro de `@foreach` se convierte en `listFor`.
- `---` antes de `@endtemplate` se importa como `rule` (es un separador real del template).

## 3. Exportación IR → Markdown

- Heading: `#` × nivel + espacio.
- Párrafo: runs con marcas; `\u000b` → `"  \n"` + indentación si está dentro de una lista.
- Listas: `- [ ] ` / `- [x] `, `- `, `1. `; ítems anidados con 2 espacios.
- Tablas: primera fila + separador (`:---`, `:---:`, `---:` desde `meta.md.align`),
  resto de filas; escapar `\|` y saltos suaves como `<br>`.
- Rule: `---`.
- Marcas: bold `**`, italic `*`, strike `~~`, code `` ` ``, link `[..](..)`,
  underline `<u>..</u>`. Color/tamaño/fuente no existen en MD: se omiten con diagnóstico
  `MD_STYLE_DROPPED` (una vez por tipo).
- Escapar en texto normal: `*`, `_`, `|`, `#` al inicio, `-`/`1.` al inicio de línea.
- El core ya normaliza mayúscula inicial y puntos finales antes de exportar.

## 3.1 Límites de bloque y separadores

- Toda lista o tabla va seguida de una línea en blanco antes del siguiente bloque.
- `---` (regla) siempre entre líneas en blanco; nunca pegado al último ítem de una lista
  (si no, el parser lo absorbe como contenido del ítem o lo interpreta como setext).
- Una lista vacía no se emite (ni `- ` ni el separador): en Docs marcaría como bullet el
  párrafo siguiente y todo el contenido posterior heredaría el formato de lista.
- Un salto suave (`"  \n"`) nunca es el último carácter de un bloque: si el ítem termina
  en salto suave, se recorta, para no dejar una línea vacía dentro de la lista.
- En tablas, un salto suave se exporta como `<br>` para no romper la fila.

## 4. CLI

```bash
# Importar el template MD (sin Docs)
bun packages/tools/cli/src/cli.mjs import --format md --file examples/templates.md --out examples/templates.md.json

# Renderizar a Markdown
bun packages/tools/cli/src/cli.mjs render --templates examples/templates.md.json --id EPIC \
  --data examples/epic.json --format md --out examples/epic.md
```

Compatibilidad: sin `--format` se mantiene el comportamiento actual (Docs).

## 5. Parity Docs ↔ MD

Test de paridad: renderizar el mismo `proposal.json` por ambos backends y comparar
la estructura normalizada (tipos, niveles, textos sin marcas, tabla/filas/columnas,
listas e ítems). Las diferencias permitidas son solo de estilo.

## 6. Casos del template del usuario

| Caso | Tratamiento |
|---|---|
| `{{timestamp: format YY.MM.DD}}` | `parseVar` ya tolera el espacio |
| `**Story {{number}} \- {{title: …}}**` | `\-` → `-`; bold del run |
| `**…**  ⏎  {{description…}}` | salto suave `\u000b` |
| `- [ ] {{description}}` | checkbox; `{{description}}` puede traer `**…**` |
| `* {{content: …}}` | bullet normal (no itálica) |
| `\| :---- \| :---- \|` | separador, alineación izquierda |
| `---` antes de `@endtemplate` | rule; en Docs se importa desde `horizontalRule` o desde un párrafo con borde inferior, y al exportar se recrea con borde inferior (`insertHorizontalRule` no existe en el API) |
| `@foreach` con línea en blanco | directiva normal |
| `@@foreach`, `@@use`, `@@template` | literal `@foreach`, `@use`, `@template` |

## 7. Fases

1. **v1 (este entregable)**: headings, párrafos, saltos suaves, listas
   (checkbox/bullet/ordered, incluidas anidadas), tablas GFM, rule, inline completo, escapes,
   CLI y tests.
2. **v2**: blockquotes, imágenes, HTML embebido, tablas con celdas multilínea, code fences
   con lenguaje.

## 8. Criterios de aceptación

- `importMarkdown(examples/templates.md)` produce EPIC y STORY, 0 warnings.
- `renderTemplate("EPIC", epic, set)` → `exportMarkdown` reproduce el template con datos:
  H1 `26.12.01-E1 …`, tabla de Definition, KPIs `- [ ]`, Story en negrita con salto
  suave y keywords en negrita, Notes con `*`.
- Round-trip `md → IR → md` estable (idempotente salvo espacios de alineación).
- Paridad estructural con el render de Docs para `proposal.json`.
- `bun test` en verde (core + adaptadores + herramientas).
