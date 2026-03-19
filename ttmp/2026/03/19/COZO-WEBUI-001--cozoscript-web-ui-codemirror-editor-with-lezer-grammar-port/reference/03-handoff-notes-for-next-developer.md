---
Title: Handoff Notes for Next Developer
Ticket: COZO-WEBUI-001
Status: active
Topics:
    - webui
    - codemirror
    - lezer
    - tree-sitter
    - cozoscript
    - syntax-highlighting
    - autocomplete
DocType: reference
Intent: long-term
Owners: []
RelatedFiles:
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/lang-cozoscript/src/cozoscript.grammar
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/lang-cozoscript/src/highlight.js
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/lang-cozoscript/src/theme.js
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/lang-cozoscript/src/complete.js
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/cozo-webui/src/main.js
ExternalSources: []
Summary: "Everything the next developer needs to pick up work on the CozoScript web editor: what's done, what's broken, how to run/test/debug, and what to work on next."
LastUpdated: 2026-03-19
WhatFor: "Onboarding the next developer working on this project"
WhenToUse: "When starting work on the CozoScript web editor for the first time"
---

# Handoff Notes for Next Developer

## What This Project Is

A web-based CozoScript editor with syntax highlighting and autocomplete, built on CodeMirror 6. CozoScript is the Datalog query language for CozoDB. The project has two packages:

- **`lang-cozoscript/`** — A standalone CodeMirror language package (Lezer grammar + highlighting + autocomplete). Reusable, publishable to npm.
- **`cozo-webui/`** — A web application wrapping the editor with an output panel, example browser, and a CozoDB WASM backend for live query execution.

There is also an older **`cozo_tui/`** (Python terminal editor) and **`tree-sitter-cozoscript/`** (original tree-sitter grammar) that the web editor was ported from. Those are reference implementations, not actively developed.

## How to Run

```bash
# Install everything
cd lang-cozoscript && npm install && cd ../cozo-webui && npm install

# Start dev server
cd cozo-webui && npx vite
# Opens at http://localhost:5173

# After ANY change to lang-cozoscript:
cd lang-cozoscript && npx lezer-generator src/cozoscript.grammar -o src/parser.js && npx rollup -c
cd ../cozo-webui && rm -rf node_modules/.vite && npx vite
```

The `rm -rf node_modules/.vite` is **mandatory** — Vite caches the pre-bundled `lang-cozoscript` and won't pick up changes without it.

## How to Test

```bash
cd lang-cozoscript

# Parse all 88 test cases (8 example files + 20 inline)
node test/test-parser.mjs

# Verify specific node types exist in trees
node test/verify-tree.mjs

# Check what CSS classes each token gets (THE key debugging tool)
node test/check-highlighting.mjs

# Check a specific query
node test/check-highlighting.mjs '?[dept, count(emp)] := *staff{dept, emp}'

# Inspect a specific node's properties
node test/inspect-node.mjs '?[count(x)] := *t[x]' --filter count,AggregationOp
```

Full testing guide: `ttmp/.../reference/02-lezer-grammar-testing-and-debugging-guide.md`

## What's Done (Working)

- **Grammar**: Complete Lezer grammar for CozoScript. Parses all 88 test cases with zero errors. Covers all rule types (inline `:=`, constant `<-`, fixed `<~`), system ops (`::relations`, `::columns`, etc.), query options (`:limit`, `:sort`, `:create`, etc.), expressions with full operator precedence, 98+ functions, 23 aggregation operators, 21 graph algorithms, braced queries, negation, disjunction, named bindings.
- **Syntax highlighting**: Most constructs are colored via `styleTags` + Catppuccin Mocha theme. Working: keywords, operators, strings, numbers, booleans, null, comments, entry marker (`?`), rule names in head, aggregation operators in rule heads (`count`, `sum`, etc.), stored relation names after `*`, function names, query option tokens (`:limit`, `:sort`), system op tokens (`::`, `relations`), column types, brackets.
- **Autocomplete**: Context-aware completions. Detects 7 context types (system_op, query_option, algorithm, rule_head, function_arg, relation_spec, general). All completion lists from the Python TUI are ported with metadata descriptions.
- **Web UI**: Three-panel layout (editor, output, example sidebar). 15 built-in examples. "Run" executes via CozoDB WASM. "Parse Only" does syntax check. "Parse Tree" shows the Lezer tree for debugging. Keyboard shortcuts: Ctrl+Enter (run), Tab (autocomplete), Ctrl+/ (comment).
- **CozoDB WASM**: Fully client-side database. Queries execute in the browser with results shown as formatted tables.

## What's Broken / Incomplete

### 1. `*` not highlighted in stored relation access

The `*` prefix in `*person{name, age}` gets no highlighting. It's a literal `"*"` token that's also used for multiplication. Could add a dedicated `StarPrefix` token or use `"StoredRelationApplication/..."` but that would color everything inside.

### Aggregation highlighting status

`count`, `sum`, `min`, `max`, etc. in rule heads are working in the current source and build. The earlier "broken" diagnosis came from two separate issues:

- `check-highlighting.mjs` uses `highlightTree()` + `classHighlighter`, which collapses `t.standard(t.function(t.variableName))` to the generic `tok-variableName` class. That output is useful for coverage, but it is not a faithful representation of the final editor styling for modified tags.
- `cozo-webui` imports `lang-cozoscript` through `dist/index.js` via the `file:../lang-cozoscript` dependency. If `src/highlight.js` changes but `lang-cozoscript` is not rebuilt, the browser will still run stale highlighting logic.

Verified working path:

- `lang-cozoscript/src/highlight.js` tags aggregation leaves by their literal names (`count`, `sum`, etc.)
- `lang-cozoscript/src/theme.js` maps `t.standard(t.function(t.variableName))` to yellow
- after `npm run build` in `lang-cozoscript` and clearing `cozo-webui/node_modules/.vite`, the browser shows rule-head `count`/`sum` in yellow

### 2. Raw strings not supported

CozoScript has raw strings: `_+"content"_+`. The grammar currently doesn't parse these. Would need an external tokenizer (a JavaScript function that the parser calls for custom tokenization). See the design doc section 6.8 for the approach.

### 3. No query history

The editor doesn't persist queries across page loads. Could use `localStorage`.

### 4. No resizable panels

The editor/output/sidebar panels are fixed-size. Could add drag handles.

## Key Files

```
lang-cozoscript/
  src/cozoscript.grammar    ← THE grammar (edit this, then recompile)
  src/parser.js             ← Generated (DO NOT EDIT — run lezer-generator)
  src/parser.terms.js       ← Generated token IDs (DO NOT EDIT)
  src/highlight.js          ← styleTags: maps node types → highlight tags
  src/theme.js              ← CSS colors for each highlight tag (Catppuccin Mocha)
  src/complete.js           ← Autocomplete: context detection + completion data
  src/index.js              ← Package entry point, bundles everything
  test/                     ← All test/debug scripts (see above)

cozo-webui/
  src/main.js               ← Entire web app in one file
  src/style.css             ← Catppuccin Mocha CSS
  src/examples.js           ← 15 built-in CozoScript examples
```

## Architecture (the highlight pipeline)

```
cozoscript.grammar
      │ (lezer-generator compiles to parser.js)
      ▼
Lezer parser ──► parse tree (node types: InlineRule, FunctionCall, etc.)
      │
      ▼
highlight.js (styleTags)
      │ Maps node type names → highlight tags (t.keyword, t.string, etc.)
      │ Uses path selectors: "FunctionName/Identifier" → t.function(t.variableName)
      ▼
theme.js (HighlightStyle)
      │ Maps highlight tags → CSS properties (color, fontWeight)
      ▼
Browser renders colored text
```

When something isn't highlighted, one of these three layers is broken. Use `check-highlighting.mjs` (checks layers 1+2) and browser dev tools (checks layer 3).

## Critical Lezer Gotcha Summary

1. **Lowercase names are anonymous**: `ruleName` = invisible in tree. `RuleName` = visible. Always capitalize if you need `styleTags` to see it.
2. **styleTags only hits leaves**: If `AggregationOp > count`, you must target `count` (the leaf), not `AggregationOp`.
3. **Path selectors**: `"FunctionName/Identifier"` targets Identifier inside FunctionName. `"Parent/..."` targets all descendants.
4. **Vite caches deps**: Always `rm -rf node_modules/.vite` after rebuilding `lang-cozoscript`.
5. **`cursor.firstChild()` mutates**: Never call it twice. Store the result.
6. **@extend keywords**: `ckw<"count">` creates a node named `count` (not `AggregationOp`). Target it by its literal name.
7. **`classHighlighter` is lossy for modified tags**: `t.standard(t.function(t.variableName))` is styled correctly by CodeMirror's `HighlightStyle`, but `classHighlighter` reduces it to a generic `tok-variableName` class. Use it for coverage and missing-token detection, not as the final arbiter of browser styling.

## Documentation

| Document | Location | What's in it |
|---|---|---|
| Design doc | `ttmp/.../design-doc/01-*.md` | Full architecture, grammar porting guide, API reference |
| Diary | `ttmp/.../reference/01-diary.md` | Step-by-step implementation history with failures and lessons |
| Testing guide | `ttmp/.../reference/02-*.md` | Debugging scripts, workflows, one-liners, pitfalls |
| This handoff | `ttmp/.../reference/03-*.md` | You are here |

## Suggested Next Steps (Priority Order)

1. **Add `*` highlighting in stored relations** — the current top syntax-highlighting gap.
2. **Add raw string support** — external tokenizer, moderate effort.
3. **Add query history** — `localStorage`, small effort.
4. **Resizable panels** — CSS/JS, moderate effort.
5. **Stored relation browser** — run `::relations` via WASM, show in sidebar.
