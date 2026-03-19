# CozoScript Language Package and Web UI

This repo contains a CodeMirror 6 language package for CozoScript and a browser-based editor powered by CozoDB WASM. The older tree-sitter grammar and Python TUI are still in the repo as reference implementations, but the active development path is the Lezer grammar plus the web UI.

## Packages

```text
lang-cozoscript/      CodeMirror language package (Lezer grammar, highlighting, autocomplete)
cozo-webui/           Vite app embedding the editor and CozoDB WASM
cozo_examples/        Example CozoScript queries used in tests and the UI
tree-sitter-cozoscript/  Older tree-sitter grammar reference
cozo_tui/             Older Python TUI reference
```

## Quick Start

```bash
make install
make dev
```

That will:

- install dependencies in both Node packages
- rebuild `lang-cozoscript`
- clear the Vite dependency cache
- start the web UI dev server

Open the URL printed by Vite, usually `http://localhost:5173`.

## Make Targets

```bash
make help
make install
make build
make test
make dev
make preview
make clean
```

What they do:

- `make install`: run `npm install` in `lang-cozoscript` and `cozo-webui`
- `make build`: build the language package, clear the Vite cache, then build the web UI
- `make test`: run the parser test suite in `lang-cozoscript`
- `make dev`: rebuild the language package, clear the Vite cache, start Vite
- `make preview`: build everything and run `vite preview`
- `make clean`: remove generated `dist/` directories and the web UI Vite cache

## Manual Workflow

If you prefer running commands package-by-package:

```bash
cd lang-cozoscript
npm install
npm run build

cd ../cozo-webui
npm install
rm -rf node_modules/.vite
npm run dev
```

## Critical Vite Cache Gotcha

`cozo-webui` depends on `lang-cozoscript` via `file:../lang-cozoscript`, and Vite aggressively caches pre-bundled dependencies. After any change to the language package, you must do both of these before trusting the browser:

1. rebuild `lang-cozoscript`
2. clear `cozo-webui/node_modules/.vite`

The top-level `make dev` and `make build` targets handle that automatically.

## Testing

The main parser test suite lives in `lang-cozoscript/test/`.

```bash
make test
```

Useful direct commands:

```bash
cd lang-cozoscript
node test/test-parser.mjs
node test/verify-tree.mjs
node test/check-highlighting.mjs
node test/inspect-node.mjs '?[count(x)] := *t[x]' --filter AggregationOp,count
```

## Current Scope

The current implementation includes:

- Lezer grammar covering inline rules, constant rules, fixed rules, system operations, query options, expressions, functions, and graph algorithms
- syntax highlighting via `styleTags` and a CodeMirror `HighlightStyle`
- context-aware autocomplete for rule heads, functions, algorithms, query options, system operations, and relation contexts
- a web UI with editor, example sidebar, parse/debug actions, and live CozoDB WASM execution

Known remaining gaps include the stored-relation `*` prefix highlighting, raw strings, query history, and resizable panels.
