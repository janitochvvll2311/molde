# Contribuir

Gracias por considerar contribuir a Molde.

## Requisitos

- **Bun ≥ 1.4.0** para runtime, tests y publicación.
- El binario `gws` autenticado solo si vas a trabajar con el adaptador o la
  herramienta de Google Docs.

## Desarrollo

```bash
bun install
bun test
bun run cli --help
```

## Estructura

- `packages/core`: parser, renderer e IR. **No debe importar** adaptadores,
  herramientas, `node:*` ni hacer I/O.
- `packages/adapters/*`: transformaciones puras entre un formato y el IR.
  No deben hacer I/O ni importar herramientas.
- `packages/tools/*`: transporte y CLI. Aquí vive el I/O.
- Los tests viven junto a cada paquete y usan `bun:test`.

## Cambios

- Añade tests para cada bug o comportamiento nuevo.
- Actualiza README/docs si cambia la API o el comportamiento.
- No incluyas secretos, IDs de documentos reales ni datos de clientes.
- Verifica antes de abrir un PR:

```bash
bun test
for pkg in packages/core packages/adapters/markdown packages/adapters/google-docs packages/tools/google-workspace packages/tools/cli; do
  (cd "$pkg" && bun pm pack --dry-run)
done
```

## Pull requests

- Un cambio acotado por PR.
- Describe el problema, la solución y cómo verificarlo.
- No cambies versiones ni publiques sin coordinación con el mantenedor.

## Publicación (mantenedores)

```bash
bun run publish:dry
bun run publish
```

Después crea el tag y la release `vX.Y.Z`. La licencia del proyecto es MIT.
