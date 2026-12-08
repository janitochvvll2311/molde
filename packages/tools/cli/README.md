# @molde/cli

Nivel 3: CLI de Molde.

```bash
molde import --doc <docId> [--tab TEMPLATES] [--meta meta.json] [--out templates.json]
molde import --format md --file templates.md [--out templates.json]
molde list --templates templates.json
molde render --templates templates.json --id EPIC --data data.json [--out blocks.json]
molde render --templates templates.json --id EPIC --data data.json --format md [--out epic.md]
molde write --doc <docId> --tab <tabId> --blocks blocks.json [--out payload.json]
molde version
molde help
```

Carga los adaptadores de forma dinámica según el comando y el formato, así que el core y
los adaptadores siguen siendo paquetes independientes. `write` e `import --doc` requieren
`@molde/google-workspace` y el binario `gws`.

Licencia: MIT.
