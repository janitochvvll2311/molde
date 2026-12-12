# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).
El proyecto sigue [SemVer](https://semver.org/lang/es/).

## [Unreleased]

## [0.2.1] - 2026-12-12

### Corregido

- ReDoS polinómico en el colapso de puntos finales del core y en el ajuste de marcas
  del exportador Markdown, detectado por CodeQL.
- CI fija las GitHub Actions por SHA y publica con permisos de solo lectura.
- Workflow `Publish` con Trusted Publishing (OIDC) y procedencia npm, sin token de
  larga duración.

## [0.2.0] - 2026-12-12

### Añadido

- Condicionales `@if`/`@else`/`@endif` y `@unless`/`@endunless` de bloque e inline.
- `@use ID` sin path pasa el `@this` actual.
- Contexto `@document`, `@this`, `@this.path`, `@index` y `@number`.
- Truthiness del lenguaje de plantillas y diagnóstico `INLINE_ELSE`.
- Diagnóstico `DUPLICATE_TEMPLATE`.
- Las directivas de plantilla ocupan su propia línea sin exigir líneas en blanco.
- Soporte de tablas GFM sin pipe inicial (`a | b` + `--- | ---`).
- Timeout configurable para `gws` (`MOLDE_GWS_TIMEOUT_MS`, 120 s por defecto).
- Validación del CLI con contexto para templates, meta, data y blocks.
- Tests de rutas de error del core, estilos de Docs y bloques Markdown no soportados.
- Test de contenido de los paquetes publicables, sin tests, ejemplos ni secretos.
- `CONTRIBUTING.md`, `SECURITY.md`, plantillas de issues/PR, CODEOWNERS y Dependabot.
- Guía de ejemplos y IDs `listKinds` ficticios.
- 119 tests con `bun:test` y cobertura de líneas cercana al 99%.

### Corregido

- El importador Markdown ya no confunde un párrafo con pipe con una tabla.

## [0.1.0] - 2026-12-12

Primera versión estable.

### Añadido

- Core headless con IR agnóstico, `@template`, `@foreach` de bloque/inline,
  `@use`, defaults, formato de fechas y escape `@@`.
- Formateo inline en valores de datos: negrita, itálica, tachado, código,
  links y subrayado.
- Listas con `checked` y `start`; tablas con filas repetidas.
- Adaptador Markdown con tablas GFM, listas anidadas, checkboxes, saltos
  suaves, reglas y round-trip.
- Adaptador Google Docs con import puro y export sobre una sesión inyectable.
- Herramienta `@molde/google-workspace` sobre el CLI `gws`.
- CLI `molde` con `import`, `list`, `render`, `write`, `version` y `help`.
- 66 tests con `bun:test`; cobertura alta en core y adaptadores.
- CI con Bun y verificación del contenido de los paquetes.
- Licencia MIT en los cinco paquetes.

### Corregido

- Pérdida de estado `checked` y `start` en listas.
- Texto duplicado antes de variables sin cierre.
- Tablas Markdown de una columna y párrafos que empiezan con `|`.
- Mezcla de listas de distinto tipo en Markdown.
- Aplanado de listas anidadas al exportar a Docs sin generar bullets vacíos.

[Unreleased]: https://github.com/janitochvvll2311/molde/compare/v0.2.1...HEAD
[0.2.1]: https://github.com/janitochvvll2311/molde/releases/tag/v0.2.1
[0.2.0]: https://github.com/janitochvvll2311/molde/releases/tag/v0.2.0
[0.1.0]: https://github.com/janitochvvll2311/molde/releases/tag/v0.1.0
