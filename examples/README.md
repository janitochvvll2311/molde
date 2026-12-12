# Ejemplos

Datos neutros para probar el motor sin depender de un documento real.

| Archivo | Contenido |
|---|---|
| `templates.md` | Plantillas `EPIC` y `STORY` en Markdown |
| `proposal.json` | Propuesta con varios epics, stories y métricas |
| `epic.json` | Un epic suelto para renderizar `EPIC` |
| `meta.json` | Mapa `listKinds` de ejemplo |

## Uso

```bash
bun run cli import --format md --file examples/templates.md --out examples/templates.md.json
bun run cli render --templates examples/templates.md.json --id EPIC --data examples/epic.json --format md
```

Los IDs de `listKinds` son ficticios. Para importar un documento real, usa los
`listId` que devuelve el documento de Google Docs; si no coinciden, el adaptador
emitirá `LIST_KIND_UNKNOWN` y usará `bullet`.
