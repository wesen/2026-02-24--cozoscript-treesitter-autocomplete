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
- **Syntax highlighting**: Most constructs are colored via `styleTags` + Catppuccin Mocha theme. Working: keywords, operators, strings, numbers, booleans, null, comments, entry marker (`?`), rule names in head, stored relation names after `*`, function names, query option tokens (`:limit`, `:sort`), system op tokens (`::`, `relations`), column types, brackets.
- **Autocomplete**: Context-aware completions. Detects 7 context types (system_op, query_option, algorithm, rule_head, function_arg, relation_spec, general). All completion lists from the Python TUI are ported with metadata descriptions.
- **Web UI**: Three-panel layout (editor, output, example sidebar). 15 built-in examples. "Run" executes via CozoDB WASM. "Parse Only" does syntax check. "Parse Tree" shows the Lezer tree for debugging. Keyboard shortcuts: Ctrl+Enter (run), Tab (autocomplete), Ctrl+/ (comment).
- **CozoDB WASM**: Fully client-side database. Queries execute in the browser with results shown as formatted tables.

## What's Broken / Incomplete

### 1. Aggregation operators not highlighted (HIGH PRIORITY)

**The problem**: `count`, `sum`, `min`, `max`, etc. in rule heads like `?[dept, count(emp)]` appear in the default text color instead of yellow (aggregation).

**Root cause**: These keywords are created by `@extend` (`ckw<"count">`) in the grammar. The `@extend` mechanism creates leaf nodes named literally `count`, `sum`, etc. inside the `AggregationOp` parent. The `styleTags` entry for these names IS present in `highlight.js`, and `inspect-node.mjs` confirms the `count` node has a non-empty `props` entry — so the tag IS assigned. However, `highlightTree` + `classHighlighter` only produces `tok-variableName` instead of the expected yellow aggregation class.

**Diagnosis so far**: The tag `t.standard(t.function(t.variableName))` is assigned to the `count` node (confirmed via `inspect-node.mjs` showing non-empty props). But `classHighlighter` maps it to just `tok-variableName`. This suggests either:
- The triple-nested tag composition (`standard(function(variableName))`) isn't being resolved by `classHighlighter` the way we expect
- Or the `Identifier` base tag from `@extend` is overriding the specialized tag

**Reproduce**: Run `node test/check-highlighting.mjs '?[dept, count(emp)] := *staff{dept, emp}'` — `count` shows `tok-variableName` instead of the expected aggregation color.

**What to try next**:
- Test with a simpler tag like `t.keyword` or `t.className` instead of the triple-nested `t.standard(t.function(t.variableName))` — determine if the issue is the tag composition or the node matching
- Check whether `@extend` nodes inherit the base `Identifier` tag and if that overrides the specialized tag — look at the Lezer source for `@extend` tag precedence
- Alternative grammar approach: remove `AggregationOp` as a wrapper rule entirely, and give `AggregationExpr` direct children using `@specialize` instead of `@extend` — this means `count`, `min` etc. can't be used as plain identifiers, but they never should be in those positions anyway
- Look at how other Lezer grammars handle contextual keyword highlighting (e.g., `lang-javascript` for `async`, `yield`)

**Files to modify**: `lang-cozoscript/src/highlight.js` (styleTags), possibly `lang-cozoscript/src/cozoscript.grammar` (AggregationOp rule)

### 2. `*` not highlighted in stored relation access

The `*` prefix in `*person{name, age}` gets no highlighting. It's a literal `"*"` token that's also used for multiplication. Could add a dedicated `StarPrefix` token or use `"StoredRelationApplication/..."` but that would color everything inside.

### 3. Raw strings not supported

CozoScript has raw strings: `_+"content"_+`. The grammar currently doesn't parse these. Would need an external tokenizer (a JavaScript function that the parser calls for custom tokenization). See the design doc section 6.8 for the approach.

### 4. No query history

The editor doesn't persist queries across page loads. Could use `localStorage`.

### 5. No resizable panels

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
7. **Tag composition**: `t.standard(t.function(t.variableName))` may not work as expected with `classHighlighter` — this is an open investigation.

## Documentation

| Document | Location | What's in it |
|---|---|---|
| Design doc | `ttmp/.../design-doc/01-*.md` | Full architecture, grammar porting guide, API reference |
| Diary | `ttmp/.../reference/01-diary.md` | Step-by-step implementation history with failures and lessons |
| Testing guide | `ttmp/.../reference/02-*.md` | Debugging scripts, workflows, one-liners, pitfalls |
| This handoff | `ttmp/.../reference/03-*.md` | You are here |

## Suggested Next Steps (Priority Order)

1. **Fix aggregation highlighting** — the #1 visual bug. See section above for diagnosis and approaches.
2. **Add `*` highlighting in stored relations** — small styleTags change.
3. **Add raw string support** — external tokenizer, moderate effort.
4. **Add query history** — `localStorage`, small effort.
5. **Resizable panels** — CSS/JS, moderate effort.
6. **Stored relation browser** — run `::relations` via WASM, show in sidebar.
