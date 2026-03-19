---
Title: CozoScript Web UI - Complete Design and Implementation Guide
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
DocType: design-doc
Intent: long-term
Owners: []
RelatedFiles:
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/tree-sitter-cozoscript/grammar.js
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/cozo_tui/cozo_tui.py
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/tree-sitter-cozoscript/src/grammar.json
ExternalSources:
    - https://codemirror.net/docs/
    - https://lezer.codemirror.net/docs/
    - https://docs.cozodb.org/en/latest/manual.html
Summary: "Comprehensive design and implementation guide for building a CozoScript web editor using CodeMirror 6, including porting the existing tree-sitter grammar to Lezer, implementing syntax highlighting, context-aware autocomplete, and a complete web UI."
LastUpdated: 2026-03-19T14:00:46.07061954-04:00
WhatFor: "Implementation guide for an intern building the CozoScript web editor"
WhenToUse: "When implementing or extending the CozoScript web UI"
---

# CozoScript Web UI - Complete Design and Implementation Guide

This document is a comprehensive guide for building a web-based CozoScript editor with syntax highlighting and context-aware autocomplete. It covers everything you need to know: what CozoScript is, how the existing parser works, how to port it to Lezer (CodeMirror's parser system), and how to assemble the full web UI. Each section includes explanatory prose, concrete code examples, architecture diagrams, and API references.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Background: What is CozoScript?](#2-background-what-is-cozoscript)
3. [Background: The Existing System](#3-background-the-existing-system)
4. [Background: CodeMirror 6 and Lezer](#4-background-codemirror-6-and-lezer)
5. [Architecture Overview](#5-architecture-overview)
6. [Part A: Porting the Grammar from Tree-Sitter to Lezer](#6-part-a-porting-the-grammar-from-tree-sitter-to-lezer)
7. [Part B: Syntax Highlighting with CodeMirror](#7-part-b-syntax-highlighting-with-codemirror)
8. [Part C: Context-Aware Autocomplete](#8-part-c-context-aware-autocomplete)
9. [Part D: Building the Web UI Shell](#9-part-d-building-the-web-ui-shell)
10. [Part E: Connecting to CozoDB](#10-part-e-connecting-to-cozodb)
11. [Implementation Plan and Milestones](#11-implementation-plan-and-milestones)
12. [Testing Strategy](#12-testing-strategy)
13. [File and Directory Layout](#13-file-and-directory-layout)
14. [Appendix A: Complete CozoScript Language Reference](#appendix-a-complete-cozoscript-language-reference)
15. [Appendix B: Tree-Sitter to Lezer Translation Cheat Sheet](#appendix-b-tree-sitter-to-lezer-translation-cheat-sheet)
16. [References](#references)

---

## 1. Executive Summary

We currently have a **terminal-based CozoScript editor** (Python + prompt_toolkit) that uses a **tree-sitter grammar** for syntax highlighting and autocomplete. The goal of this ticket is to build a **web-based equivalent** using **CodeMirror 6**, the modern browser code editor framework.

The core technical challenge is **porting the tree-sitter grammar to Lezer**, CodeMirror's native incremental parser. Once the parser exists, CodeMirror gives us syntax highlighting, code folding, and bracket matching for free. We then build a custom autocomplete extension that provides context-aware completions (just like the TUI does today).

The deliverables are:

- **`lang-cozoscript`**: A standalone CodeMirror language package containing the Lezer grammar, syntax highlighting theme, and autocomplete provider
- **`cozo-webui`**: A web application shell wrapping the CodeMirror editor with an output panel, example browser, and optional CozoDB backend connection

### Why CodeMirror 6?

CodeMirror 6 is the standard for building code editors in the browser. Unlike Monaco (VS Code's editor), CodeMirror is modular, lightweight (~150KB vs ~3MB), mobile-friendly, and designed for extensibility. Its native parser system, Lezer, provides incremental parsing -- meaning the parser only re-parses the changed portion of the document, giving real-time feedback even on large files.

### Why not use tree-sitter-wasm in the browser?

Tree-sitter can run in the browser via WebAssembly, and there are CodeMirror integrations for it. However:

- The Lezer ecosystem is **natively integrated** with CodeMirror -- highlighting, folding, indentation, and autocomplete all plug directly into the parse tree
- Lezer grammars are **much smaller** (~10-30KB vs ~150KB+ for tree-sitter WASM)
- Lezer's incremental parsing is **designed for editors** -- it handles partial/invalid documents gracefully
- The CozoScript grammar is small enough that porting is straightforward (the grammar.js is only 630 lines)

---

## 2. Background: What is CozoScript?

### 2.1 CozoDB in 60 Seconds

CozoDB is an embedded relational database that uses **Datalog** as its query language instead of SQL. Datalog is a logic programming language where you define rules that describe relationships, and the database engine evaluates them. CozoScript is CozoDB's dialect of Datalog with extensions for graph algorithms, stored relations, and transactions.

If you are familiar with SQL, here is a rough mental model:

| SQL Concept | CozoScript Equivalent |
|---|---|
| `SELECT ... FROM ... WHERE ...` | `?[cols] := *rel{...}, filter` |
| `INSERT INTO ...` | `?[cols] <- [[data]] :put rel {...}` |
| `CREATE TABLE ...` | `:create rel {key => value}` |
| `JOIN` | Multiple relation atoms in a rule body |
| Subquery | Named rules + recursion |
| Stored procedure | Fixed rules with algorithms |

### 2.2 CozoScript by Example

Here is a minimal "hello world":

```cozoscript
# A constant rule: the data is defined inline
?[] <- [["Hello", "World", "from CozoScript!"]]
```

The `?` is the "entry point" rule -- it is what gets returned as query output. The `<-` operator defines a constant rule (literal data).

A more realistic query:

```cozoscript
# Define city data inline
cities[name, country, population] <- [
    ["Tokyo", "Japan", 13960000],
    ["Delhi", "India", 32940000],
    ["Shanghai", "China", 24870000],
]

# Query cities with population > 25 million
?[name, country] := cities[name, country, pop], pop > 25000000
```

This defines a named rule `cities` with constant data, then defines the entry rule `?` that filters it. The `:=` operator defines an inline (Datalog) rule. The comma between `cities[...]` and `pop > 25000000` means "AND".

Graph algorithms use "fixed rules" with the `<~` operator:

```cozoscript
?[node, rank] <~ PageRank(
    *web_edges[],
    theta: 0.85,
    iterations: 20
)
:sort -rank
:limit 10
```

The `*` prefix means "stored relation" (a persistent table in the database). The `:sort` and `:limit` are query options.

### 2.3 The Three Rule Types

CozoScript has exactly three kinds of rules, distinguished by their operator:

```
rule_head := rule_body          # Inline rule (Datalog inference)
rule_head <- [[literal_data]]   # Constant rule (inline data)
rule_head <~ Algorithm(args)    # Fixed rule (built-in algorithm)
```

Every query is composed of one or more of these rules, optionally followed by query options (`:limit`, `:sort`, `:create`, etc.). System operations start with `::` (e.g., `::relations`, `::columns person`).

### 2.4 Complete Language Elements

The language has these major components (all of which our grammar must parse):

**Statements:**
- System operations: `::relations`, `::columns`, `::remove`, `::rename`, `::explain`, etc.
- Query blocks: one or more rules + query options, optionally wrapped in `{...}`

**Rules:**
- Rule head: `?[vars]` (entry rule) or `name[vars]` (named rule)
- Aggregation in rule head: `?[dept, count(emp), sum(salary)]`
- Inline rules: `head := body` where body is a conjunction/disjunction of atoms
- Constant rules: `head <- [[row1], [row2], ...]`
- Fixed rules: `head <~ Algorithm(args)`

**Rule Body Atoms:**
- Stored relation access: `*person[name, age]` or `*person{name, age: a}`
- Named rule application: `cities[name, country, pop]`
- Unification: `full_name = concat(first, " ", last)`
- Membership: `status in ["active", "pending"]`
- Expression filter: `age > 18 && salary < 100000`
- Negation: `not *banned[user_id]`
- Disjunction: `clause1 or clause2`

**Expressions:**
- Arithmetic: `+`, `-`, `*`, `/`, `%`, `^`
- Comparison: `>`, `<`, `>=`, `<=`, `==`, `!=`
- Logic: `&&`, `||`, `!`
- String concat: `++`
- Null coalesce: `~`
- 98+ built-in functions: `abs()`, `concat()`, `length()`, `sqrt()`, `regex_matches()`, etc.
- Special forms: `if(cond, then, else)`, `try(expr1, expr2)`, `cond(c1, v1, c2, v2, ...)`

**Query Options:**
- `:limit N`, `:offset N`, `:timeout N`, `:sleep N`
- `:sort col1, -col2` (+ ascending, - descending)
- `:assert none`, `:assert some`
- `:create rel {key_cols => value_cols}`
- `:put rel {...}`, `:rm rel {...}`, `:replace rel {...}`
- `:ensure rel {...}`, `:ensure_not rel {...}`
- `:yield name` (pass results to next query block)

**21 Graph Algorithms:**
`PageRank`, `BFS`, `DFS`, `ShortestPathDijkstra`, `ShortestPathAStar`, `KShortestPathYen`, `ConnectedComponents`, `StronglyConnectedComponents`, `DegreeCentrality`, `ClosenessCentrality`, `BetweennessCentrality`, `CommunityDetectionLouvain`, `LabelPropagation`, `ClusteringCoefficients`, `RandomWalk`, `Constant`, `ReorderSort`, `CsvReader`

**23 Aggregation Operators:**
`count`, `count_unique`, `sum`, `mean`, `min`, `max`, `collect`, `unique`, `group_count`, `union`, `intersection`, `choice`, `choice_rand`, `min_cost`, `shortest`, `latest_by`, `smallest_by`, `product`, `variance`, `std_dev`, `bit_and`, `bit_or`, `bit_xor`

**8 Column Types:**
`Int`, `Float`, `String`, `Bool`, `Bytes`, `Uuid`, `List`, `Validity`

---

## 3. Background: The Existing System

### 3.1 Project Files That Matter

```
tree-sitter-cozoscript/
  grammar.js          ← THE SOURCE OF TRUTH for the grammar (630 lines)
  src/grammar.json    ← Auto-generated JSON representation
  src/parser.c        ← Auto-generated C parser (31,000 lines)
  cozoscript.so       ← Compiled shared library

cozo_tui/
  cozo_tui.py         ← Python TUI with highlighting + autocomplete (1,211 lines)

cozo_examples/
  01_basic.cozo through 08_complex_queries.cozo  ← Test corpus
```

### 3.2 The Tree-Sitter Grammar (grammar.js)

The file `tree-sitter-cozoscript/grammar.js` is the single source of truth for CozoScript's syntax. Tree-sitter grammars are defined as JavaScript objects that describe the language using combinators:

```javascript
module.exports = grammar({
  name: 'cozoscript',

  extras: $ => [/\s/, $.comment],    // Whitespace and comments are ignored
  word: $ => $.identifier,            // Keyword extraction rule

  conflicts: $ => [                   // Ambiguities the parser must handle
    [$.rule_head_var, $.expression],
    [$.function_name, $.identifier],
    [$.algorithm_name, $.identifier],
    [$.aggregation_op, $.identifier],
    [$.bare_query],
  ],

  rules: {
    source_file: $ => repeat1(choice($.system_op, $.query_block)),
    // ... 100+ rules
  },
});
```

**Key grammar combinators** (you will need to translate these to Lezer):

| Tree-sitter | Meaning | Lezer Equivalent |
|---|---|---|
| `seq(a, b, c)` | Match a then b then c | `a b c` (juxtaposition) |
| `choice(a, b)` | Match a or b | `a \| b` |
| `repeat(a)` | Zero or more a | `a*` |
| `repeat1(a)` | One or more a | `a+` |
| `optional(a)` | Zero or one a | `a?` |
| `token(...)` | Atomic token (no inner nodes) | `@tokens { ... }` |
| `prec(n, ...)` | Precedence | `@precedence { ... }` |
| `field('name', ...)` | Named field | (Lezer uses node type names) |

### 3.3 Grammar Structure Walk-Through

The grammar has a clear hierarchical structure. Here is the top-down decomposition:

```
source_file
  ├── system_op              (::relations, ::columns rel, etc.)
  │     ├── sys_relations    (:: relations)
  │     ├── sys_columns      (:: columns relation_name)
  │     ├── sys_remove       (:: remove name1, name2)
  │     ├── sys_rename       (:: rename old -> new)
  │     ├── sys_explain      (:: explain { query })
  │     └── ... (11 total)
  │
  └── query_block
        ├── braced_query     ({ rules... options... })
        └── bare_query       (rules... options...)
              ├── rule_def (1+)
              │     ├── inline_rule    (head := body)
              │     ├── fixed_rule     (head <~ Algorithm(...))
              │     └── const_rule     (head <- [[...]])
              │
              └── query_option (0+)
                    ├── opt_limit      (:limit expr)
                    ├── opt_sort       (:sort col1, -col2)
                    ├── opt_create     (:create rel {spec})
                    └── ... (12 total)
```

Each **rule_def** has:
- A **rule_head**: `rule_name [ rule_head_args ]`
  - rule_name is either `?` (entry point) or an identifier
  - rule_head_args are variables, optionally wrapped in aggregation: `count(emp)`
- A **body** depending on rule type:
  - Inline: disjunction of conjunctions of atoms
  - Constant: a list literal `[[...], [...]]`
  - Fixed: `AlgorithmName(args)`

### 3.4 The Python TUI (cozo_tui.py)

The TUI has four major subsystems that we need to port:

**A. Syntax Highlighting** (lines 51-237):
- Parses the document with tree-sitter
- Maps node types to color styles via `NODE_STYLE_MAP` (150 entries)
- Traverses the parse tree, collecting leaf tokens with their styles
- Returns styled text line-by-line

**B. Context-Aware Autocomplete** (lines 240-686):
- Analyzes text before cursor using regex patterns
- Determines context: `system_op`, `query_option`, `algorithm`, `rule_head`, `function_arg`, `rule_body`, `general`
- Returns context-appropriate completions with metadata descriptions
- Tracks user-defined relations from `:create`/`:put` patterns

**C. Example Browser** (lines 692-834):
- 15 built-in CozoScript examples with name, code, and description
- Navigable list that loads examples into the editor

**D. TUI Shell** (lines 903-1211):
- Three-pane layout: editor, output, sidebar
- Key bindings for completion, running, example browsing
- Catppuccin-inspired dark theme with 40+ style definitions

### 3.5 The Highlighting Color Scheme

The TUI uses a Catppuccin Mocha-inspired dark theme. We will port this to CodeMirror:

| Element | Color | Hex |
|---|---|---|
| Keywords (`not`, `or`, `and`, `in`) | Purple | `#cba6f7` |
| Operators (`:=`, `<~`, `==`, `+`) | Cyan | `#89dceb` |
| Entry rule (`?`) | Pink | `#f38ba8` |
| Null literal | Pink | `#f38ba8` |
| Boolean literal | Peach | `#fab387` |
| Numbers | Green | `#a6e3a1` |
| Strings | Green | `#a6e3a1` |
| Escape sequences | Teal | `#94e2d5` |
| Rule names | Blue | `#89b4fa` |
| Aggregations | Yellow | `#f9e2af` |
| Algorithms | Yellow bold | `#f9e2af` |
| Functions | Cyan | `#89dceb` |
| Query option keywords | Purple bold | `#cba6f7` |
| System ops | Pink bold | `#f38ba8` |
| Stored relation `*` | Pink bold | `#f38ba8` |
| Stored relation name | Light blue | `#74c7ec` |
| Column types | Peach | `#fab387` |
| Comments | Gray italic | `#585b70` |
| Errors | Red bg, dark text | `#f38ba8` bg |
| Editor bg | Dark blue | `#1e1e2e` |
| Text | Light gray | `#cdd6f4` |

---

## 4. Background: CodeMirror 6 and Lezer

### 4.1 CodeMirror 6 Architecture

CodeMirror 6 is a modular editor framework. Unlike CM5 or Monaco, everything is an **extension** -- even basic features like line numbers, syntax highlighting, and key bindings are opt-in extensions.

```
┌─────────────────────────────────────────────────────────┐
│                     CodeMirror 6                         │
│                                                         │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐              │
│  │ EditorState│  │EditorView │  │Extensions│              │
│  │ (immutable │  │ (DOM +   │  │ (plugins)│              │
│  │  document) │  │ rendering)│  │          │              │
│  └─────┬─────┘  └─────┬─────┘  └────┬─────┘              │
│        │              │              │                    │
│        ▼              ▼              ▼                    │
│  ┌─────────────────────────────────────────┐             │
│  │            Transaction System            │             │
│  │  (all state changes go through here)    │             │
│  └─────────────────────────────────────────┘             │
│                                                         │
│  Key Extensions for Our Project:                        │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐   │
│  │ Language  │ │Highlight │ │Autocomplete│ │  Theme  │   │
│  │ Support  │ │  (from   │ │ (custom   │ │ (custom │   │
│  │ (Lezer)  │ │  Lezer)  │ │ provider) │ │  CSS)   │   │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘   │
└─────────────────────────────────────────────────────────┘
```

The core packages you will use:

| Package | Purpose |
|---|---|
| `@codemirror/state` | Immutable document state, transactions, extensions |
| `@codemirror/view` | DOM rendering, event handling, decorations |
| `@codemirror/language` | Language support framework (wraps Lezer) |
| `@codemirror/autocomplete` | Completion UI and provider interface |
| `@codemirror/commands` | Standard editor commands (undo, select, etc.) |
| `@codemirror/highlight` | Syntax highlighting via Lezer tags |
| `@lezer/lr` | LR parser runtime (what your grammar compiles to) |
| `@lezer/generator` | Grammar compiler (build tool) |
| `@lezer/highlight` | Highlighting tag system |

### 4.2 How Lezer Works

Lezer is an **incremental LR parser** designed for code editors. Key properties:

1. **Incremental**: When the user types a character, Lezer re-parses only the affected region, reusing the rest of the tree. This makes it fast enough for real-time use.

2. **Error-tolerant**: Unlike compilers that stop at the first error, Lezer keeps parsing past errors, producing a "best-effort" tree. This is essential for editors where the code is usually incomplete/invalid while being typed.

3. **Grammar format**: Lezer uses a custom grammar notation (`.grammar` files) that gets compiled to JavaScript parser tables.

A Lezer grammar file looks like this:

```
@top SourceFile { statement+ }

statement { SystemOp | QueryBlock }

SystemOp { "::" systemOpName args? }

QueryBlock { BracedQuery | BareQuery }
BracedQuery { "{" BareQuery "}" }
BareQuery { RuleDef+ QueryOption* }

// ... more rules ...

@tokens {
  Identifier { $[a-zA-Z_] $[a-zA-Z0-9_]* }
  Number { $[0-9]+ }
  String { '"' (!["\\] | "\\" _)* '"' }
  Comment { "#" ![\n]* }
  space { $[ \t\n\r]+ }
}

@skip { space | Comment }
```

Key differences from tree-sitter:
- Grammar is a **declarative text format**, not JavaScript
- Tokens are defined in a `@tokens` block (not as rules)
- Whitespace/comments handled via `@skip`
- Precedence handled via `@precedence` declarations
- No `field()` -- use meaningful node type names instead
- Conflict resolution uses `@precedence` and `@specialize` instead of `conflicts`

### 4.3 How Lezer Connects to CodeMirror Highlighting

The highlighting pipeline works as follows:

```
Lezer Grammar              CodeMirror
─────────────              ──────────

.grammar file
      │
      ▼ (compile with @lezer/generator)
Parser tables (JS)
      │
      ▼ (at runtime)
Parse tree
      │
      ▼ (styleTags maps node types → tags)
Tag assignments ──────────► highlightStyle maps tags → CSS
      │                            │
      ▼                            ▼
Decorated ranges            Styled DOM elements
```

Step 1: In your grammar, node types get names (e.g., `Identifier`, `String`, `Comment`).

Step 2: You define a `styleTags` mapping that associates node types with **highlight tags** from `@lezer/highlight`:

```typescript
import { styleTags, tags as t } from "@lezer/highlight";

const cozoHighlighting = styleTags({
  Comment: t.comment,
  String: t.string,
  Number: t.number,
  "true false": t.bool,
  null: t.null,
  Identifier: t.variableName,
  FunctionName: t.function(t.variableName),
  // ...
});
```

Step 3: You define a `HighlightStyle` that maps tags to CSS:

```typescript
import { HighlightStyle } from "@codemirror/language";

const cozoTheme = HighlightStyle.define([
  { tag: t.comment, color: "#585b70", fontStyle: "italic" },
  { tag: t.string, color: "#a6e3a1" },
  { tag: t.number, color: "#a6e3a1" },
  { tag: t.keyword, color: "#cba6f7", fontWeight: "bold" },
  // ...
]);
```

### 4.4 How CodeMirror Autocomplete Works

CodeMirror's `@codemirror/autocomplete` package provides:

1. **A completion source interface**: You write a function that receives the editor context and returns completions
2. **The completion UI**: Drop-down menu, filtering, keyboard navigation
3. **Activation triggers**: Explicit (Ctrl+Space) or automatic (typing)

```typescript
import { autocompletion, CompletionContext } from "@codemirror/autocomplete";

function cozoCompletions(context: CompletionContext) {
  // Get the text around the cursor
  let word = context.matchBefore(/[\w:]+/);
  if (!word) return null;

  // Determine what kind of completions to show
  // (this is where the context analysis from cozo_tui.py goes)
  let options = [];

  if (word.text.startsWith("::")) {
    options = SYSTEM_OPS.map(op => ({
      label: op,
      type: "keyword",
      detail: "System operation",
    }));
  }
  // ... more context logic ...

  return {
    from: word.from,
    options: options,
    filter: true,  // CodeMirror filters by prefix automatically
  };
}
```

### 4.5 The Language Support Bundle

CodeMirror provides a `LanguageSupport` class that bundles the parser, highlighting, and extensions into a single object:

```typescript
import { LRLanguage, LanguageSupport } from "@codemirror/language";

const cozoLanguage = LRLanguage.define({
  parser: cozoParser.configure({
    props: [
      cozoHighlighting,        // styleTags mapping
      indentNodeProp.add({...}), // auto-indent rules
      foldNodeProp.add({...}),   // code folding rules
    ],
  }),
  languageData: {
    commentTokens: { line: "#" },
    closeBrackets: { brackets: ["(", "[", "{", '"', "'"] },
  },
});

function cozoscript() {
  return new LanguageSupport(cozoLanguage, [
    cozoLanguage.data.of({
      autocomplete: cozoCompletions,
    }),
  ]);
}
```

---

## 5. Architecture Overview

### 5.1 Component Diagram

```
┌──────────────────────────────────────────────────────────────────────┐
│                         cozo-webui                                    │
│                                                                      │
│  ┌───────────────────────────────────────────────────────────────┐   │
│  │                        App Shell                               │   │
│  │  ┌─────────┐  ┌──────────────────────┐  ┌──────────────────┐ │   │
│  │  │ Toolbar  │  │   CodeMirror Editor   │  │  Example Panel  │ │   │
│  │  │ (Run,   │  │                        │  │  (15 examples)  │ │   │
│  │  │  Theme, │  │  ┌──────────────────┐ │  │                  │ │   │
│  │  │  etc.)  │  │  │ lang-cozoscript  │ │  │  Click to load   │ │   │
│  │  └─────────┘  │  │                  │ │  │  into editor     │ │   │
│  │               │  │ ┌──────────────┐ │ │  └──────────────────┘ │   │
│  │               │  │ │ Lezer Parser │ │ │                        │   │
│  │               │  │ │ (incremental)│ │ │                        │   │
│  │               │  │ └──────┬───────┘ │ │                        │   │
│  │               │  │        │         │ │                        │   │
│  │               │  │ ┌──────▼───────┐ │ │                        │   │
│  │               │  │ │  Highlighting│ │ │                        │   │
│  │               │  │ │  (styleTags) │ │ │                        │   │
│  │               │  │ └──────────────┘ │ │                        │   │
│  │               │  │                  │ │                        │   │
│  │               │  │ ┌──────────────┐ │ │                        │   │
│  │               │  │ │ Autocomplete │ │ │                        │   │
│  │               │  │ │ (context-    │ │ │                        │   │
│  │               │  │ │  aware)      │ │ │                        │   │
│  │               │  │ └──────────────┘ │ │                        │   │
│  │               │  └──────────────────┘ │                        │   │
│  │               └──────────────────────┘                        │   │
│  │                                                                │   │
│  │  ┌──────────────────────────────────────────────────────────┐ │   │
│  │  │                    Output Panel                           │ │   │
│  │  │  (Parse results, query output, errors)                   │ │   │
│  │  └──────────────────────────────────────────────────────────┘ │   │
│  └───────────────────────────────────────────────────────────────┘   │
│                                                                      │
│  ┌───────────────────┐                                               │
│  │  CozoDB Backend   │  (Optional: WASM or HTTP API)                │
│  │  Connection       │                                               │
│  └───────────────────┘                                               │
└──────────────────────────────────────────────────────────────────────┘
```

### 5.2 Package Structure

We will create two npm packages:

**`lang-cozoscript/`** - The language support package (reusable, publishable):
- Lezer grammar definition
- Compiled parser
- Syntax highlighting (styleTags + theme)
- Autocomplete provider
- Language configuration (comments, brackets, folding, indentation)

**`cozo-webui/`** - The web application:
- React/Vite SPA (or plain HTML + JS)
- CodeMirror editor instance with lang-cozoscript
- Output panel for query results
- Example browser sidebar
- Optional CozoDB WASM/HTTP backend

### 5.3 Data Flow

```
User types character
      │
      ▼
EditorState.update(transaction)
      │
      ├──► Lezer parser (incremental re-parse)
      │         │
      │         ▼
      │    Updated parse tree
      │         │
      │         ├──► Highlighting extension reads tree, applies styles
      │         │
      │         └──► Autocomplete reads tree for context
      │
      ├──► Autocomplete provider called (if triggered)
      │         │
      │         ▼
      │    Analyzes cursor context in parse tree
      │         │
      │         ▼
      │    Returns filtered completions
      │
      └──► View re-renders affected viewport region
```

---

## 6. Part A: Porting the Grammar from Tree-Sitter to Lezer

This is the most critical and technically demanding part. You are translating `tree-sitter-cozoscript/grammar.js` (630 lines) into a `cozoscript.grammar` file for Lezer.

### 6.1 Setting Up the Lezer Build Pipeline

Create the language package:

```bash
mkdir -p lang-cozoscript/src
cd lang-cozoscript
npm init -y
npm install @lezer/lr @lezer/highlight @codemirror/language
npm install -D @lezer/generator rollup @rollup/plugin-node-resolve
```

Add build scripts to `package.json`:

```json
{
  "scripts": {
    "build-grammar": "lezer-generator src/cozoscript.grammar -o src/parser.js",
    "build": "npm run build-grammar && rollup -c",
    "test": "node test/test-parser.js"
  }
}
```

The `lezer-generator` CLI compiles `.grammar` files into JavaScript parser tables. This is analogous to `tree-sitter generate` which compiles `grammar.js` into `parser.c`.

### 6.2 The Grammar File: Top-Level Structure

Create `lang-cozoscript/src/cozoscript.grammar`:

```
// CozoScript Lezer Grammar
// Ported from tree-sitter-cozoscript/grammar.js

@top SourceFile { statement+ }

@skip { space | Comment }

statement {
  SystemOp |
  QueryBlock
}
```

Compare with tree-sitter:

```javascript
// tree-sitter grammar.js
source_file: $ => repeat1(choice($.system_op, $.query_block))
extras: $ => [/\s/, $.comment]
```

The `@top` directive defines the root node (like `source_file` in tree-sitter). The `@skip` directive replaces `extras` -- both mean "these tokens can appear between any other tokens and are silently consumed."

### 6.3 Translating System Operations

Tree-sitter version:

```javascript
system_op: $ => choice(
  $.sys_relations,
  $.sys_columns,
  // ...
),
sys_relations: $ => seq('::', 'relations'),
sys_columns: $ => seq('::', 'columns', $.relation_name),
sys_remove: $ => seq('::', 'remove', $.relation_name_list),
```

Lezer version:

```
SystemOp {
  SysRelations |
  SysColumns |
  SysRemove |
  SysRename |
  SysShowTriggers |
  SysSetTriggers |
  SysAccessLevel |
  SysRunning |
  SysKill |
  SysCompact |
  SysExplain
}

SysRelations { "::" kw<"relations"> }
SysColumns { "::" kw<"columns"> RelationName }
SysRemove { "::" kw<"remove"> RelationNameList }
SysRename { "::" kw<"rename"> RenamePair ("," RenamePair)* }
RenamePair { RelationName "->" RelationName }
SysShowTriggers { "::" kw<"show_triggers"> RelationName }
SysSetTriggers { "::" kw<"set_triggers"> RelationName TriggerClause* }
TriggerClause { kw<"on"> TriggerEvent "{" BareQuery "}" }
TriggerEvent { kw<"put"> | kw<"rm"> | kw<"replace"> }
SysAccessLevel { "::" kw<"access_level"> AccessLevel RelationNameList }
AccessLevel { kw<"normal"> | kw<"protected"> | kw<"read_only"> | kw<"hidden"> }
SysRunning { "::" kw<"running"> }
SysKill { "::" kw<"kill"> expression }
SysCompact { "::" kw<"compact"> }
SysExplain { "::" kw<"explain"> "{" BareQuery "}" }

RelationNameList { RelationName ("," RelationName)* }
```

Note the `kw<"...">` template. This is a Lezer idiom for matching keywords that should be treated as keywords rather than identifiers. We will define it later:

```
kw<term> { @specialize[@name={term}]<Identifier, term> }
```

The `@specialize` directive tells Lezer: "When the scanner matches an `Identifier` whose text equals `term`, treat it as a keyword instead." This is how Lezer avoids ambiguity between keywords and identifiers -- the same mechanism tree-sitter uses with `word: $ => $.identifier`.

### 6.4 Translating Query Blocks and Rules

Tree-sitter:

```javascript
query_block: $ => choice($.braced_query, $.bare_query),
braced_query: $ => seq('{', $.bare_query, '}'),
bare_query: $ => seq($.rule_def, repeat($.rule_def), repeat($.query_option)),
rule_def: $ => choice($.inline_rule, $.fixed_rule, $.const_rule),
inline_rule: $ => seq($.rule_head, ':=', $.rule_body),
fixed_rule: $ => seq($.rule_head, '<~', $.fixed_rule_body),
const_rule: $ => seq($.rule_head, '<-', $.list_literal),
```

Lezer:

```
QueryBlock {
  BracedQuery |
  BareQuery
}

BracedQuery { "{" BareQuery "}" }

BareQuery { RuleDef+ QueryOption* }

RuleDef {
  InlineRule |
  FixedRule |
  ConstRule
}

InlineRule { RuleHead ":=" RuleBody }
FixedRule { RuleHead "<~" FixedRuleBody }
ConstRule { RuleHead "<-" ListLiteral }
```

### 6.5 Translating Rule Heads and Aggregation

Tree-sitter:

```javascript
rule_head: $ => seq($.rule_name, '[', optional($.rule_head_args), ']'),
rule_name: $ => choice(field('entry', '?'), field('name', $.identifier)),
rule_head_args: $ => seq($.rule_head_var, repeat(seq(',', $.rule_head_var))),
rule_head_var: $ => choice($.aggregation_expr, $.identifier, '_'),
aggregation_expr: $ => seq($.aggregation_op, '(', $.expression, ')'),
aggregation_op: $ => choice('min', 'max', 'count', /* ... 23 total */),
```

Lezer:

```
RuleHead { RuleName "[" RuleHeadArgs? "]" }

RuleName { EntryMarker | Identifier }
EntryMarker { "?" }

RuleHeadArgs { RuleHeadVar ("," RuleHeadVar)* }

RuleHeadVar {
  AggregationExpr |
  Identifier |
  Wildcard
}

AggregationExpr { AggregationOp "(" expression ")" }

AggregationOp {
  @specialize[@name=AggregationOp]<Identifier,
    "min" | "max" | "union" | "intersection" | "choice" |
    "min_cost" | "shortest" | "bit_and" | "bit_or" |
    "count" | "count_unique" | "collect" | "unique" |
    "group_count" | "bit_xor" | "latest_by" | "smallest_by" |
    "choice_rand" | "mean" | "sum" | "product" |
    "variance" | "std_dev">
}

Wildcard { "_" }
```

### 6.6 Translating the Expression System (Operator Precedence)

This is where tree-sitter and Lezer differ most. Tree-sitter uses nested rules for precedence:

```javascript
// tree-sitter: each level calls the next
expression: $ => $._or_expr,
_or_expr: $ => choice($.or_expr, $._and_expr),
or_expr: $ => seq($._or_expr, '||', $._and_expr),
_and_expr: $ => choice($.and_expr, $._cmp_expr),
and_expr: $ => seq($._and_expr, '&&', $._cmp_expr),
// ... 8 more levels
```

Lezer uses explicit precedence declarations:

```
@precedence {
  unary,
  power @right,
  multiply @left,
  add @left,
  coalesce @left,
  equality @left,
  modulo @left,
  comparison @left,
  and @left,
  or @left
}

expression {
  OrExpr |
  AndExpr |
  ComparisonExpr |
  ModExpr |
  EqualityExpr |
  AddExpr |
  MultiplyExpr |
  PowerExpr |
  CoalesceExpr |
  UnaryExpr |
  PrimaryExpr
}

OrExpr { expression !or LogicOr expression }
AndExpr { expression !and LogicAnd expression }
ComparisonExpr { expression !comparison ComparisonOp expression }
ModExpr { expression !modulo "%" expression }
EqualityExpr { expression !equality EqualityOp expression }
AddExpr { expression !add AddOp expression }
MultiplyExpr { expression !multiply MultiplyOp expression }
PowerExpr { expression !power "^" expression }
CoalesceExpr { expression !coalesce "~" expression }
UnaryExpr { !unary UnaryOp expression }
PrimaryExpr {
  Literal |
  SpecialForm |
  FunctionCall |
  ParenExpr |
  ListLiteral |
  Identifier
}

LogicOr { "||" }
LogicAnd { "&&" }
ComparisonOp { ">=" | "<=" | ">" | "<" }
EqualityOp { "==" | "!=" }
AddOp { "+" | "-" | "++" }
MultiplyOp { "*" | "/" }
UnaryOp { "-" | "!" }
ParenExpr { "(" expression ")" }
```

The `!or`, `!and`, etc. are **precedence markers** -- they reference the names declared in `@precedence`. The `@left` and `@right` annotations control associativity. This replaces tree-sitter's nested rule approach.

**Important**: The order in `@precedence` goes from **highest to lowest** precedence (top to bottom). So `unary` binds tightest and `or` binds loosest, matching CozoScript's operator precedence.

### 6.7 Translating Tokens

Tree-sitter defines tokens inline using regex:

```javascript
identifier: $ => /[a-zA-Z_][a-zA-Z0-9_]*/,
integer_literal: $ => token(choice(
  /[0-9][0-9_]*/,
  /0x[0-9a-fA-F][0-9a-fA-F_]*/,
  /0o[0-7][0-7_]*/,
  /0b[01][01_]*/,
)),
float_literal: $ => token(choice(
  /[0-9][0-9_]*\.[0-9][0-9_]*/,
  /[0-9][0-9_]*(\.[0-9][0-9_]*)?[eE][+-]?[0-9]+/,
  /\.[0-9][0-9_]*/,
)),
comment: $ => token(choice(seq('#', /.*/), seq('//', /.*/))),
```

Lezer uses a `@tokens` block:

```
@tokens {
  Identifier { $[a-zA-Z_] $[a-zA-Z0-9_]* }

  // Relation names can have dots
  RelationName { $[a-zA-Z_] $[a-zA-Z0-9_]* ("." $[a-zA-Z_] $[a-zA-Z0-9_]*)* }

  // Number literals
  Integer {
    $[0-9] $[0-9_]* |
    "0x" $[0-9a-fA-F] $[0-9a-fA-F_]* |
    "0o" $[0-7] $[0-7_]* |
    "0b" $[01] $[01_]*
  }

  Float {
    $[0-9] $[0-9_]* "." $[0-9] $[0-9_]* |
    $[0-9] $[0-9_]* ("." $[0-9] $[0-9_]*)? $[eE] $[+\-]? $[0-9]+ |
    "." $[0-9] $[0-9_]*
  }

  // Strings
  stringContent { !["\\]+ }
  singleStringContent { !['\\]+ }
  EscapeSequence { "\\" ($["\\/bfnrt] | "u" $[0-9a-fA-F] $[0-9a-fA-F] $[0-9a-fA-F] $[0-9a-fA-F]) }

  Comment { ("#" | "//") ![\n]* }

  space { $[ \t\n\r]+ }

  // Multi-character operators
  ":=" { ":=" }
  "<~" { "<~" }
  "<-" { "<-" }
  "=>" { "=>" }
  "::" { "::" }
  "||" { "||" }
  "&&" { "&&" }
  "==" { "==" }
  "!=" { "!=" }
  ">=" { ">=" }
  "<=" { "<=" }
  "++" { "++" }

  // Single-character operators
  @precedence {
    Float, Integer,       // Float before Integer (longer match)
    "::", ":=",          // Multi-char before single-char
    "<~", "<-", "<=",
    ">=", "==", "!=",
    "||", "&&", "++",
    ":", "=", "<", ">",
    "+", "-", "*", "/", "%", "^", "~", "!",
    Comment, space,
    RelationName, Identifier  // RelationName before Identifier (longer match)
  }
}
```

**Critical difference**: In Lezer's `@tokens` block, the `@precedence` section controls **tokenizer ambiguity** -- when two token rules could match the same input, the one listed first wins. This is essential for:
- `Float` vs `Integer` (e.g., `3.14` should be Float, not Integer + `.` + Integer)
- `::` vs `:` (e.g., `::relations` should tokenize as `::` + `relations`, not `:` + `:` + `relations`)
- `<=` vs `<` followed by `=`
- `RelationName` vs `Identifier` (e.g., `person.rev` should be one RelationName token)

### 6.8 Handling Strings

Strings are more complex because they need to track escape sequences inside them. In Lezer, you typically use **external tokenizers** or nested token rules:

```
String {
  DoubleQuotedString |
  SingleQuotedString |
  RawString
}

DoubleQuotedString { '"' (stringContent | EscapeSequence)* '"' }
SingleQuotedString { "'" (singleStringContent | EscapeSequence)* "'" }
```

For raw strings (`_+"..."_+`), you may need an **external tokenizer** because the delimiter is variable-length. External tokenizers are JavaScript functions that the parser calls when it cannot match tokens with the grammar alone:

```typescript
// In a separate file: src/tokens.ts
import { ExternalTokenizer, ContextTracker } from "@lezer/lr";
import { RawString } from "./parser.terms.js";

export const rawString = new ExternalTokenizer((input) => {
  // Count leading underscores
  let underscores = 0;
  while (input.next === 95 /* _ */) { underscores++; input.advance(); }
  if (underscores === 0 || input.next !== 43 /* + */) return;
  input.advance(); // skip +
  if (input.next !== 34 /* " */) return;
  input.advance(); // skip opening "

  // Scan until closing "_+" with matching underscore count
  while (input.next !== -1) {
    if (input.next === 34 /* " */) {
      input.advance();
      // Check for closing _+
      let closingUnderscores = 0;
      let pos = input.pos;
      if (input.next === 95) {
        while (input.next === 95) { closingUnderscores++; input.advance(); }
        if (input.next === 43 && closingUnderscores >= underscores) {
          input.advance();
          input.acceptToken(RawString);
          return;
        }
      }
    }
    input.advance();
  }
});
```

Register the external tokenizer in the grammar:

```
@external tokens rawString from "./tokens" { RawString }
```

### 6.9 Handling Keywords vs Identifiers

CozoScript has many keywords that are also valid identifiers in other contexts (e.g., `min` is both an aggregation operator and a function name). Lezer handles this with `@specialize` and `@extend`:

- `@specialize`: Replace the base token entirely. Use for **true keywords** that are never identifiers in that context.
- `@extend`: Add the token as an additional possibility. Use for **contextual keywords** that could also be identifiers.

For CozoScript:

```
// True keywords that are always keywords
kw<term> { @specialize[@name={term}]<Identifier, term> }

// Contextual keywords (could be identifier in other contexts)
ckw<term> { @extend[@name={term}]<Identifier, term> }
```

Use `kw<>` for: `not`, `or`, `and`, `in`, `null`, `true`, `false`, `default`, `on`, `none`, `some`

Use `ckw<>` for: aggregation operators (`min`, `max`, `count`, ...), function names (`abs`, `sqrt`, ...), algorithm names (`PageRank`, `BFS`, ...)

### 6.10 Complete Grammar Skeleton

Here is the complete grammar structure (with some rules abbreviated for space):

```
// cozoscript.grammar - Complete Lezer grammar for CozoScript

@top SourceFile { statement+ }

@skip { space | Comment }

// ── Statements ──────────────────────────────────────
statement { SystemOp | QueryBlock }

// ── System Operations ───────────────────────────────
SystemOp {
  SysRelations | SysColumns | SysRemove | SysRename |
  SysShowTriggers | SysSetTriggers | SysAccessLevel |
  SysRunning | SysKill | SysCompact | SysExplain
}
SysRelations { "::" kw<"relations"> }
SysColumns { "::" kw<"columns"> RelationName }
SysRemove { "::" kw<"remove"> RelationNameList }
SysRename { "::" kw<"rename"> RenamePair ("," RenamePair)* }
SysShowTriggers { "::" kw<"show_triggers"> RelationName }
SysSetTriggers { "::" kw<"set_triggers"> RelationName TriggerClause* }
SysAccessLevel { "::" kw<"access_level"> AccessLevel RelationNameList }
SysRunning { "::" kw<"running"> }
SysKill { "::" kw<"kill"> expression }
SysCompact { "::" kw<"compact"> }
SysExplain { "::" kw<"explain"> "{" BareQuery "}" }
RenamePair { RelationName "->" RelationName }
TriggerClause { kw<"on"> TriggerEvent "{" BareQuery "}" }
TriggerEvent { kw<"put"> | kw<"rm"> | kw<"replace"> }
AccessLevel { kw<"normal"> | kw<"protected"> | kw<"read_only"> | kw<"hidden"> }
RelationNameList { RelationName ("," RelationName)* }

// ── Query Blocks ────────────────────────────────────
QueryBlock { BracedQuery | BareQuery }
BracedQuery { "{" BareQuery "}" }
BareQuery { RuleDef+ QueryOption* }

// ── Rule Definitions ────────────────────────────────
RuleDef { InlineRule | FixedRule | ConstRule }
InlineRule { RuleHead Assign RuleBody }
FixedRule { RuleHead FixedArrow FixedRuleBody }
ConstRule { RuleHead ConstArrow ListLiteral }
Assign { ":=" }
FixedArrow { "<~" }
ConstArrow { "<-" }

// ── Rule Head ───────────────────────────────────────
RuleHead { RuleName "[" RuleHeadArgs? "]" }
RuleName { EntryMarker | Identifier }
EntryMarker { "?" }
RuleHeadArgs { RuleHeadVar ("," RuleHeadVar)* }
RuleHeadVar { AggregationExpr | Identifier | Wildcard }
AggregationExpr { AggregationOp "(" expression ")" }
Wildcard { "_" }

// ── Aggregation Operators ───────────────────────────
AggregationOp {
  ckw<"min"> | ckw<"max"> | ckw<"union"> | ckw<"intersection"> |
  ckw<"choice"> | ckw<"min_cost"> | ckw<"shortest"> |
  ckw<"bit_and"> | ckw<"bit_or"> | ckw<"count"> |
  ckw<"count_unique"> | ckw<"collect"> | ckw<"unique"> |
  ckw<"group_count"> | ckw<"bit_xor"> | ckw<"latest_by"> |
  ckw<"smallest_by"> | ckw<"choice_rand"> | ckw<"mean"> |
  ckw<"sum"> | ckw<"product"> | ckw<"variance"> | ckw<"std_dev">
}

// ── Inline Rule Body ────────────────────────────────
RuleBody { Disjunction }
Disjunction { Conjunction (kw<"or"> Conjunction)* }
Conjunction { Clause (("," | kw<"and">) Clause)* }
Clause { NegatedClause | Atom }
NegatedClause { kw<"not"> Atom }
Atom {
  StoredRelationApplication |
  RuleApplication |
  UnificationAtom |
  InAtom |
  ExpressionAtom
}
RuleApplication { (Identifier | "_new" | "_old") "[" BindingList? "]" }
StoredRelationApplication {
  "*" RelationName ("[" BindingList? "]" | "{" NamedBindingList? "}")
}
BindingList { Binding ("," Binding)* }
Binding { Identifier | Wildcard | Literal }
NamedBindingList { NamedBinding ("," NamedBinding)* }
NamedBinding { Identifier ":" Binding | Identifier }
UnificationAtom { Identifier "=" expression }
InAtom { Identifier kw<"in"> expression }
ExpressionAtom { expression }

// ── Fixed Rule Body ─────────────────────────────────
FixedRuleBody { AlgorithmName "(" FixedRuleArgs? ")" }
AlgorithmName {
  ckw<"Constant"> | ckw<"ReorderSort"> | ckw<"CsvReader"> |
  ckw<"ConnectedComponents"> | ckw<"StronglyConnectedComponents"> |
  ckw<"SCC"> | ckw<"ShortestPathDijkstra"> |
  ckw<"ShortestPathAStar"> | ckw<"KShortestPathYen"> |
  ckw<"BreadthFirstSearch"> | ckw<"BFS"> |
  ckw<"DepthFirstSearch"> | ckw<"DFS"> |
  ckw<"ClusteringCoefficients"> | ckw<"CommunityDetectionLouvain"> |
  ckw<"LabelPropagation"> | ckw<"DegreeCentrality"> |
  ckw<"PageRank"> | ckw<"ClosenessCentrality"> |
  ckw<"BetweennessCentrality"> | ckw<"RandomWalk"> |
  Identifier
}
FixedRuleArgs { FixedRuleArg ("," FixedRuleArg)* }
FixedRuleArg { NamedOption | RelationArg }
NamedOption { Identifier ":" expression }
RelationArg {
  "*" RelationName ("[" BindingList? "]")? |
  Identifier "[" BindingList? "]"
}

// ── Query Options ───────────────────────────────────
QueryOption {
  OptLimit | OptOffset | OptTimeout | OptSleep |
  OptSort | OptAssert | OptCreate | OptPut |
  OptRm | OptEnsure | OptEnsureNot | OptReplace | OptYield
}
OptLimit { ":limit" expression }
OptOffset { ":offset" expression }
OptTimeout { ":timeout" expression }
OptSleep { ":sleep" expression }
OptSort { (":sort" | ":order") SortArgList }
OptAssert { ":assert" (kw<"none"> | kw<"some">) }
OptCreate { ":create" RelationName RelationSpec }
OptPut { ":put" RelationName RelationSpec }
OptRm { ":rm" RelationName RelationSpec }
OptEnsure { ":ensure" RelationName RelationSpec }
OptEnsureNot { ":ensure_not" RelationName RelationSpec }
OptReplace { ":replace" RelationName RelationSpec }
OptYield { ":yield" Identifier }
SortArgList { SortArg ("," SortArg)* }
SortArg { ("+" | "-")? expression }
RelationSpec { "{" KeySpec ("=>" ValueSpec)? "}" }
KeySpec { ColSpec ("," ColSpec)* }
ValueSpec { ColSpec ("," ColSpec)* }
ColSpec { Identifier ColTypeAnnotation? ColDefault? }
ColTypeAnnotation { ":" ColType }
ColType { colTypeName "?"? }
colTypeName {
  kw<"Int"> | kw<"Float"> | kw<"String"> | kw<"Bool"> |
  kw<"Bytes"> | kw<"Uuid"> | kw<"List"> | kw<"Validity">
}
ColDefault { kw<"default"> expression }

// ── Expressions ─────────────────────────────────────
@precedence {
  unary @left,
  power @right,
  multiply @left,
  add @left,
  coalesce @left,
  equality @left,
  modulo @left,
  comparison @left,
  and @left,
  or @left
}

expression[@isGroup=Expression] {
  OrExpr | AndExpr | ComparisonExpr | ModExpr |
  EqualityExpr | AddExpr | MultiplyExpr |
  PowerExpr | CoalesceExpr | UnaryExpr | PrimaryExpr
}

OrExpr { expression !or "||" expression }
AndExpr { expression !and "&&" expression }
ComparisonExpr { expression !comparison (">=" | "<=" | ">" | "<") expression }
ModExpr { expression !modulo "%" expression }
EqualityExpr { expression !equality ("==" | "!=") expression }
AddExpr { expression !add ("+" | "-" | "++") expression }
MultiplyExpr { expression !multiply ("*" | "/") expression }
PowerExpr { expression !power "^" expression }
CoalesceExpr { expression !coalesce "~" expression }
UnaryExpr { !unary ("-" | "!") expression }

PrimaryExpr {
  Literal | SpecialForm | FunctionCall | ParenExpr | ListLiteral | Identifier
}

// ── Functions ───────────────────────────────────────
FunctionCall { FunctionName "(" ArgList? ")" }
FunctionName { Identifier }   // Highlighted via styleTags mapping
ArgList { expression ("," expression)* }

// ── Special Forms ───────────────────────────────────
SpecialForm { TryForm | IfForm | CondForm }
TryForm { kw<"try"> "(" expression ("," expression)* ")" }
IfForm { kw<"if"> "(" expression "," expression ("," expression)? ")" }
CondForm { kw<"cond"> "(" expression "," expression ("," expression "," expression)* ")" }

// ── Literals ────────────────────────────────────────
Literal { NullLiteral | BoolLiteral | Float | Integer | String }
NullLiteral { kw<"null"> }
BoolLiteral { @specialize[@name=BoolLiteral]<Identifier, "true" | "false"> }

String { DoubleQuotedString | SingleQuotedString | RawString }
DoubleQuotedString { '"' (stringContent | EscapeSequence)* '"' }
SingleQuotedString { "'" (singleStringContent | EscapeSequence)* "'" }

ListLiteral { "[" (listElement ("," listElement)* ","?)? "]" }
listElement { ListLiteral | expression }

ParenExpr { "(" expression ")" }

// ── Keyword Templates ───────────────────────────────
kw<term> { @specialize[@name={term}]<Identifier, term> }
ckw<term> { @extend[@name={term}]<Identifier, term> }

// ── Token Rules ─────────────────────────────────────
@tokens {
  Identifier { $[a-zA-Z_] $[a-zA-Z0-9_]* }
  RelationName { $[a-zA-Z_] $[a-zA-Z0-9_]* ("." $[a-zA-Z_] $[a-zA-Z0-9_]*)* }

  Integer {
    $[0-9] $[0-9_]* |
    "0x" $[0-9a-fA-F] $[0-9a-fA-F_]* |
    "0o" $[0-7] $[0-7_]* |
    "0b" $[01] $[01_]*
  }

  Float {
    $[0-9] $[0-9_]* "." $[0-9] $[0-9_]* |
    $[0-9] $[0-9_]* ("." $[0-9] $[0-9_]*)? $[eE] $[+\-]? $[0-9]+ |
    "." $[0-9] $[0-9_]*
  }

  stringContent { !["\\]+ }
  singleStringContent { !['\\]+ }
  EscapeSequence {
    "\\" ($["\\/bfnrt] | "u" $[0-9a-fA-F] $[0-9a-fA-F] $[0-9a-fA-F] $[0-9a-fA-F])
  }

  Comment { ("#" | "//") ![\n]* }
  space { $[ \t\n\r]+ }

  // Query option tokens (colon-prefixed keywords)
  ":limit" ":offset" ":timeout" ":sleep"
  ":sort" ":order" ":assert"
  ":create" ":put" ":rm" ":ensure" ":ensure_not" ":replace" ":yield"

  // Multi-character operators
  ":=" "<~" "<-" "=>" "::" "->"
  "||" "&&" "==" "!=" ">=" "<=" "++"

  @precedence {
    Float, Integer,
    "::", ":=", "<=", "<~", "<-",
    ">=", "==", "!=", "||", "&&", "++",
    ":limit", ":offset", ":timeout", ":sleep",
    ":sort", ":order", ":assert",
    ":create", ":put", ":rm", ":ensure", ":ensure_not", ":replace", ":yield",
    "->", "=>",
    ":", "=", "<", ">",
    "+", "-", "*", "/", "%", "^", "~", "!",
    Comment, space,
    RelationName, Identifier
  }
}

@external tokens rawString from "./tokens" { RawString }

@detectDelim
```

### 6.11 Testing the Grammar

Create test files that parse all the example corpus files:

```javascript
// test/test-parser.js
import { parser } from "../src/parser.js";
import * as fs from "fs";
import * as path from "path";

const exampleDir = "../../cozo_examples";
const files = fs.readdirSync(exampleDir).filter(f => f.endsWith('.cozo'));

for (const file of files) {
  const source = fs.readFileSync(path.join(exampleDir, file), 'utf-8');
  // Split by blank lines (each example is a separate query)
  const queries = source.split(/\n\n+/);

  for (const query of queries) {
    if (!query.trim() || query.trim().startsWith('#')) continue;
    const tree = parser.parse(query);
    // Check for error nodes
    let hasError = false;
    tree.iterate({
      enter(node) {
        if (node.type.isError) {
          hasError = true;
          console.error(`PARSE ERROR in ${file}: ${query.slice(0, 60)}...`);
          console.error(`  at position ${node.from}-${node.to}`);
        }
      }
    });
    if (!hasError) {
      console.log(`OK: ${file} - ${query.trim().split('\n')[0].slice(0, 50)}`);
    }
  }
}
```

---

## 7. Part B: Syntax Highlighting with CodeMirror

### 7.1 The styleTags Mapping

This maps Lezer node types to CodeMirror highlight tags. It is the Lezer equivalent of `NODE_STYLE_MAP` in `cozo_tui.py`:

```typescript
// src/highlight.ts
import { styleTags, tags as t } from "@lezer/highlight";

export const cozoHighlighting = styleTags({
  // Comments
  Comment: t.lineComment,

  // Literals
  NullLiteral: t.null,
  BoolLiteral: t.bool,
  Integer: t.integer,
  Float: t.float,
  "DoubleQuotedString SingleQuotedString RawString": t.string,
  EscapeSequence: t.escape,

  // Keywords
  "not or and in default on none some": t.keyword,
  "true false": t.bool,
  "null": t.null,
  "try if cond": t.controlKeyword,

  // Operators
  'Assign FixedArrow ConstArrow "=>" "="': t.definitionOperator,
  '"||" "&&"': t.logicOperator,
  '"==" "!=" ">=" "<=" ">" "<"': t.compareOperator,
  '"+" "-" "++" "*" "/" "%" "^" "~" "!"': t.arithmeticOperator,

  // Rule structure
  EntryMarker: t.special(t.variableName),
  RuleName: t.definition(t.variableName),
  AggregationOp: t.standard(t.function(t.variableName)),
  AlgorithmName: t.standard(t.className),
  FunctionName: t.function(t.variableName),

  // Stored relations
  '"*"': t.special(t.punctuation),
  RelationName: t.special(t.variableName),

  // Query options
  '":limit" ":offset" ":timeout" ":sleep" ":sort" ":order"': t.keyword,
  '":assert" ":create" ":put" ":rm" ":ensure" ":ensure_not"': t.keyword,
  '":replace" ":yield"': t.keyword,

  // System operations
  '"::"': t.special(t.keyword),
  "SysRelations SysColumns SysRemove SysRename SysRunning SysKill SysCompact SysExplain": t.special(t.keyword),

  // Types
  "ColType": t.typeName,

  // Identifiers
  Identifier: t.variableName,
  Wildcard: t.special(t.variableName),

  // Brackets
  '"(" ")"': t.paren,
  '"[" "]"': t.squareBracket,
  '"{" "}"': t.brace,
});
```

### 7.2 The Catppuccin Theme

```typescript
// src/theme.ts
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

// Catppuccin Mocha color palette
const palette = {
  rosewater: "#f5e0dc",
  flamingo:  "#f2cdcd",
  pink:      "#f5c2e7",
  mauve:     "#cba6f7",  // Purple - keywords
  red:       "#f38ba8",  // Pink - system ops, entry marker
  maroon:    "#eba0ac",
  peach:     "#fab387",  // Peach - booleans, types
  yellow:    "#f9e2af",  // Yellow - aggregation, algorithms
  green:     "#a6e3a1",  // Green - strings, numbers
  teal:      "#94e2d5",  // Teal - escape sequences
  sky:       "#89dceb",  // Cyan - operators, functions
  sapphire:  "#74c7ec",  // Light blue - relation names
  blue:      "#89b4fa",  // Blue - rule names
  lavender:  "#b4befe",
  text:      "#cdd6f4",
  subtext1:  "#bac2de",
  subtext0:  "#a6adc8",
  overlay2:  "#9399b2",
  overlay1:  "#7f849c",
  overlay0:  "#6c7086",
  surface2:  "#585b70",  // Gray - comments
  surface1:  "#45475a",
  surface0:  "#313244",
  base:      "#1e1e2e",  // Editor background
  mantle:    "#181825",
  crust:     "#11111b",
};

export const cozoEditorTheme = EditorView.theme({
  "&": {
    color: palette.text,
    backgroundColor: palette.base,
  },
  ".cm-content": {
    caretColor: palette.blue,
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: palette.blue,
  },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
    backgroundColor: palette.surface1,
  },
  ".cm-gutters": {
    backgroundColor: palette.mantle,
    color: palette.overlay0,
    border: "none",
  },
  ".cm-activeLineGutter": {
    backgroundColor: palette.surface0,
  },
  ".cm-activeLine": {
    backgroundColor: palette.surface0 + "40",  // 25% opacity
  },
  ".cm-tooltip": {
    backgroundColor: palette.surface0,
    color: palette.text,
    border: `1px solid ${palette.surface1}`,
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: palette.blue,
    color: palette.base,
  },
}, { dark: true });

export const cozoHighlightStyle = HighlightStyle.define([
  // Keywords
  { tag: t.keyword, color: palette.mauve, fontWeight: "bold" },
  { tag: t.controlKeyword, color: palette.mauve, fontWeight: "bold" },

  // Operators
  { tag: t.definitionOperator, color: palette.sky },
  { tag: t.logicOperator, color: palette.sky },
  { tag: t.compareOperator, color: palette.sky },
  { tag: t.arithmeticOperator, color: palette.sky },

  // Literals
  { tag: t.null, color: palette.red },
  { tag: t.bool, color: palette.peach },
  { tag: t.integer, color: palette.green },
  { tag: t.float, color: palette.green },
  { tag: t.string, color: palette.green },
  { tag: t.escape, color: palette.teal },

  // Names
  { tag: t.definition(t.variableName), color: palette.blue, fontWeight: "bold" },
  { tag: t.function(t.variableName), color: palette.sky },
  { tag: t.special(t.variableName), color: palette.sapphire },
  { tag: t.standard(t.function(t.variableName)), color: palette.yellow },
  { tag: t.standard(t.className), color: palette.yellow, fontWeight: "bold" },
  { tag: t.variableName, color: palette.text },
  { tag: t.typeName, color: palette.peach },

  // System ops
  { tag: t.special(t.keyword), color: palette.red, fontWeight: "bold" },

  // Punctuation
  { tag: t.special(t.punctuation), color: palette.red, fontWeight: "bold" },

  // Comments
  { tag: t.lineComment, color: palette.surface2, fontStyle: "italic" },

  // Errors
  { tag: t.invalid, color: palette.base, backgroundColor: palette.red },
]);
```

### 7.3 Bundling the Language Extension

```typescript
// src/index.ts
import { parser } from "./parser.js";
import { LRLanguage, LanguageSupport, indentNodeProp, foldNodeProp } from "@codemirror/language";
import { syntaxHighlighting } from "@codemirror/language";
import { cozoHighlighting } from "./highlight.js";
import { cozoHighlightStyle, cozoEditorTheme } from "./theme.js";
import { cozoCompletions } from "./complete.js";

export const cozoLanguage = LRLanguage.define({
  parser: parser.configure({
    props: [
      cozoHighlighting,
      // Indentation: indent inside braces and brackets
      indentNodeProp.add({
        BracedQuery: cx => cx.baseIndent + cx.unit,
        ListLiteral: cx => cx.baseIndent + cx.unit,
        RelationSpec: cx => cx.baseIndent + cx.unit,
        FixedRuleBody: cx => cx.baseIndent + cx.unit,
      }),
      // Code folding: fold braced queries, list literals, relation specs
      foldNodeProp.add({
        BracedQuery: (node) => ({ from: node.from + 1, to: node.to - 1 }),
        ListLiteral: (node) => ({ from: node.from + 1, to: node.to - 1 }),
        RelationSpec: (node) => ({ from: node.from + 1, to: node.to - 1 }),
      }),
    ],
  }),
  languageData: {
    commentTokens: { line: "#" },
    closeBrackets: { brackets: ["(", "[", "{", '"', "'"] },
  },
});

export function cozoscript() {
  return new LanguageSupport(cozoLanguage, [
    cozoLanguage.data.of({
      autocomplete: cozoCompletions,
    }),
    syntaxHighlighting(cozoHighlightStyle),
    cozoEditorTheme,
  ]);
}

export { cozoHighlightStyle, cozoEditorTheme } from "./theme.js";
```

---

## 8. Part C: Context-Aware Autocomplete

### 8.1 Porting the Context Detection Logic

The Python TUI's `get_context()` function uses regex to determine what completions to show. In CodeMirror, we can do better -- we have access to the **parse tree** at the cursor position:

```typescript
// src/complete.ts
import { CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import { syntaxTree } from "@codemirror/language";

export function cozoCompletions(context: CompletionContext): CompletionResult | null {
  const tree = syntaxTree(context.state);
  const nodeBefore = tree.resolveInner(context.pos, -1);
  const textBefore = context.state.sliceDoc(
    context.state.doc.lineAt(context.pos).from,
    context.pos
  );

  // Determine completion context from parse tree
  const completionContext = detectContext(nodeBefore, textBefore);

  // Match the current word
  let word = context.matchBefore(/[\w:]+/);
  if (!word && !context.explicit) return null;
  let from = word ? word.from : context.pos;

  let options = getCompletionsForContext(completionContext, word?.text || "");

  if (options.length === 0) return null;

  return {
    from,
    options,
    validFor: /^[\w:]*$/,  // Keep filtering as user types
  };
}

type CozoContext =
  | "system_op"
  | "query_option"
  | "algorithm"
  | "rule_head"
  | "function_arg"
  | "rule_body"
  | "relation_spec"
  | "general";

function detectContext(node: any, textBefore: string): CozoContext {
  // Walk up the tree to find enclosing context
  let current = node;
  while (current) {
    const name = current.type.name;

    // Inside a system operation
    if (name === "SystemOp" || textBefore.trimStart().startsWith("::")) {
      return "system_op";
    }

    // Query option context
    if (name.startsWith("Opt") || /^\s*:(?!:)\w*$/.test(textBefore)) {
      return "query_option";
    }

    // After <~ - algorithm context
    if (name === "FixedRuleBody" || name === "AlgorithmName") {
      return "algorithm";
    }

    // In rule head - aggregation context
    if (name === "RuleHead" || name === "RuleHeadArgs" || name === "RuleHeadVar") {
      return "rule_head";
    }

    // In function call
    if (name === "FunctionCall" || name === "ArgList") {
      return "function_arg";
    }

    // In relation spec
    if (name === "RelationSpec" || name === "ColSpec" || name === "ColTypeAnnotation") {
      return "relation_spec";
    }

    // In rule body
    if (name === "RuleBody" || name === "Conjunction" || name === "Disjunction") {
      return "rule_body";
    }

    current = current.parent;
  }

  // Also check text-based patterns (fallback for incomplete parse trees)
  if (textBefore.trimStart().startsWith("::")) return "system_op";
  if (/^\s*:(?!:)/.test(textBefore)) return "query_option";
  if (/<~\s*\w*$/.test(textBefore)) return "algorithm";

  return "general";
}
```

### 8.2 The Completion Data

Port all the completion lists and metadata from `cozo_tui.py`:

```typescript
// src/completions-data.ts

interface CozoCompletion {
  label: string;
  type: string;
  detail: string;
  boost?: number;  // Higher = shown first
}

export const SYSTEM_OPS: CozoCompletion[] = [
  { label: "::relations", type: "keyword", detail: "List all stored relations" },
  { label: "::columns",   type: "keyword", detail: "List columns of a relation" },
  { label: "::remove",    type: "keyword", detail: "Remove stored relations" },
  { label: "::rename",    type: "keyword", detail: "Rename a stored relation" },
  { label: "::show_triggers", type: "keyword", detail: "Show triggers for a relation" },
  { label: "::set_triggers", type: "keyword", detail: "Set triggers for a relation" },
  { label: "::access_level", type: "keyword", detail: "Set access level" },
  { label: "::running",   type: "keyword", detail: "Show running queries" },
  { label: "::kill",      type: "keyword", detail: "Kill a running query" },
  { label: "::compact",   type: "keyword", detail: "Run compaction" },
  { label: "::explain",   type: "keyword", detail: "Explain query plan" },
];

export const QUERY_OPTIONS: CozoCompletion[] = [
  { label: ":limit",      type: "keyword", detail: "Limit output to N rows" },
  { label: ":offset",     type: "keyword", detail: "Skip first N rows" },
  { label: ":timeout",    type: "keyword", detail: "Abort after N seconds" },
  { label: ":sleep",      type: "keyword", detail: "Wait N seconds after completion" },
  { label: ":sort",       type: "keyword", detail: "Sort output by columns" },
  { label: ":order",      type: "keyword", detail: "Alias for :sort" },
  { label: ":assert",     type: "keyword", detail: "Assert none/some rows exist" },
  { label: ":create",     type: "keyword", detail: "Create a stored relation" },
  { label: ":put",        type: "keyword", detail: "Insert/upsert rows" },
  { label: ":rm",         type: "keyword", detail: "Remove rows" },
  { label: ":ensure",     type: "keyword", detail: "Ensure rows exist" },
  { label: ":ensure_not", type: "keyword", detail: "Ensure rows do not exist" },
  { label: ":replace",    type: "keyword", detail: "Replace all rows" },
  { label: ":yield",      type: "keyword", detail: "Yield result for chaining" },
];

export const AGGREGATION_OPS: CozoCompletion[] = [
  { label: "count",        type: "function", detail: "Count values" },
  { label: "count_unique", type: "function", detail: "Count unique values" },
  { label: "sum",          type: "function", detail: "Sum of values" },
  { label: "mean",         type: "function", detail: "Mean of values" },
  { label: "min",          type: "function", detail: "Aggregate minimum (semi-lattice)" },
  { label: "max",          type: "function", detail: "Aggregate maximum (semi-lattice)" },
  { label: "collect",      type: "function", detail: "Collect values into list" },
  { label: "unique",       type: "function", detail: "Collect unique values into list" },
  { label: "group_count",  type: "function", detail: "Count occurrences per value" },
  { label: "union",        type: "function", detail: "Union of lists (semi-lattice)" },
  { label: "intersection", type: "function", detail: "Intersection of lists (semi-lattice)" },
  { label: "choice",       type: "function", detail: "Choose non-null value (semi-lattice)" },
  { label: "choice_rand",  type: "function", detail: "Randomly choose a value" },
  { label: "min_cost",     type: "function", detail: "Choose list with minimum cost" },
  { label: "shortest",     type: "function", detail: "Shortest list (semi-lattice)" },
  { label: "latest_by",    type: "function", detail: "Value with maximum timestamp" },
  { label: "smallest_by",  type: "function", detail: "Value with minimum cost" },
  { label: "product",      type: "function", detail: "Product of values" },
  { label: "variance",     type: "function", detail: "Sample variance" },
  { label: "std_dev",      type: "function", detail: "Sample standard deviation" },
  { label: "bit_and",      type: "function", detail: "Bitwise AND (semi-lattice)" },
  { label: "bit_or",       type: "function", detail: "Bitwise OR (semi-lattice)" },
  { label: "bit_xor",      type: "function", detail: "Bitwise XOR" },
];

export const ALGORITHMS: CozoCompletion[] = [
  { label: "PageRank",                    type: "class", detail: "PageRank centrality algorithm" },
  { label: "BFS",                         type: "class", detail: "Breadth-first search" },
  { label: "BreadthFirstSearch",          type: "class", detail: "Breadth-first search" },
  { label: "DFS",                         type: "class", detail: "Depth-first search" },
  { label: "DepthFirstSearch",            type: "class", detail: "Depth-first search" },
  { label: "ShortestPathDijkstra",        type: "class", detail: "Dijkstra's shortest path" },
  { label: "ShortestPathAStar",           type: "class", detail: "A* shortest path" },
  { label: "KShortestPathYen",            type: "class", detail: "Yen's K shortest paths" },
  { label: "ConnectedComponents",         type: "class", detail: "Find connected components" },
  { label: "StronglyConnectedComponents", type: "class", detail: "Find strongly connected components" },
  { label: "SCC",                         type: "class", detail: "Strongly connected components (alias)" },
  { label: "DegreeCentrality",            type: "class", detail: "Compute degree centrality" },
  { label: "ClosenessCentrality",         type: "class", detail: "Compute closeness centrality" },
  { label: "BetweennessCentrality",       type: "class", detail: "Compute betweenness centrality" },
  { label: "CommunityDetectionLouvain",   type: "class", detail: "Louvain community detection" },
  { label: "LabelPropagation",            type: "class", detail: "Label propagation community detection" },
  { label: "ClusteringCoefficients",      type: "class", detail: "Compute clustering coefficients" },
  { label: "RandomWalk",                  type: "class", detail: "Perform random walk on graph" },
  { label: "Constant",                    type: "class", detail: "Return constant data" },
  { label: "ReorderSort",                 type: "class", detail: "Sort and reorder relation" },
  { label: "CsvReader",                   type: "class", detail: "Read CSV data" },
];

// 98+ built-in functions (abridged for space; port all from cozo_tui.py FUNCTIONS list)
export const FUNCTIONS: CozoCompletion[] = [
  // Math
  { label: "abs",    type: "function", detail: "Absolute value" },
  { label: "floor",  type: "function", detail: "Floor of a number" },
  { label: "ceil",   type: "function", detail: "Ceiling of a number" },
  { label: "round",  type: "function", detail: "Round to nearest integer" },
  { label: "sqrt",   type: "function", detail: "Square root" },
  { label: "pow",    type: "function", detail: "Power: x^y" },
  { label: "exp",    type: "function", detail: "Natural exponential e^x" },
  { label: "ln",     type: "function", detail: "Natural logarithm" },
  { label: "log2",   type: "function", detail: "Base-2 logarithm" },
  { label: "log10",  type: "function", detail: "Base-10 logarithm" },
  { label: "sin",    type: "function", detail: "Sine" },
  { label: "cos",    type: "function", detail: "Cosine" },
  // String
  { label: "concat",      type: "function", detail: "Concatenate strings or lists" },
  { label: "length",      type: "function", detail: "Length of string or list" },
  { label: "lowercase",   type: "function", detail: "Convert to lowercase" },
  { label: "uppercase",   type: "function", detail: "Convert to uppercase" },
  { label: "trim",        type: "function", detail: "Trim whitespace" },
  { label: "starts_with", type: "function", detail: "Check string prefix" },
  { label: "ends_with",   type: "function", detail: "Check string suffix" },
  { label: "split",       type: "function", detail: "Split string" },
  { label: "str_replace", type: "function", detail: "Replace in string" },
  // List
  { label: "get",     type: "function", detail: "Get element from list by index" },
  { label: "first",   type: "function", detail: "First element of list" },
  { label: "last",    type: "function", detail: "Last element of list" },
  { label: "append",  type: "function", detail: "Append to list" },
  { label: "reverse", type: "function", detail: "Reverse a list" },
  { label: "flatten", type: "function", detail: "Flatten nested list" },
  { label: "sorted",  type: "function", detail: "Sort a list" },
  // Type
  { label: "is_null",   type: "function", detail: "Check if value is null" },
  { label: "is_int",    type: "function", detail: "Check if value is integer" },
  { label: "is_float",  type: "function", detail: "Check if value is float" },
  { label: "is_string", type: "function", detail: "Check if value is string" },
  { label: "to_int",    type: "function", detail: "Convert to integer" },
  { label: "to_float",  type: "function", detail: "Convert to float" },
  { label: "to_string", type: "function", detail: "Convert to string" },
  // Timestamp
  { label: "now",              type: "function", detail: "Current timestamp" },
  { label: "format_timestamp", type: "function", detail: "Format timestamp as RFC3339" },
  { label: "parse_timestamp",  type: "function", detail: "Parse RFC3339 string" },
  // Regex
  { label: "regex_matches",     type: "function", detail: "Test regex match" },
  { label: "regex_replace",     type: "function", detail: "Replace first regex match" },
  { label: "regex_replace_all", type: "function", detail: "Replace all regex matches" },
  // Random
  { label: "rand_float",   type: "function", detail: "Random float in [0,1]" },
  { label: "rand_int",     type: "function", detail: "Random integer in range" },
  { label: "rand_uuid_v4", type: "function", detail: "Generate random UUID v4" },
  // Special forms
  { label: "try",  type: "keyword", detail: "Try expressions, return first non-error" },
  { label: "if",   type: "keyword", detail: "Conditional: if(cond, then, else)" },
  { label: "cond", type: "keyword", detail: "Multi-branch conditional" },
  // ... port remaining ~50 functions from cozo_tui.py FUNCTIONS list
];

export const COL_TYPES: CozoCompletion[] = [
  { label: "Int",      type: "type", detail: "Integer type" },
  { label: "Float",    type: "type", detail: "Float type" },
  { label: "String",   type: "type", detail: "String type" },
  { label: "Bool",     type: "type", detail: "Boolean type" },
  { label: "Bytes",    type: "type", detail: "Bytes type" },
  { label: "Uuid",     type: "type", detail: "UUID type" },
  { label: "List",     type: "type", detail: "List type" },
  { label: "Validity", type: "type", detail: "Validity (timestamp) type" },
];

export const KEYWORDS: CozoCompletion[] = [
  { label: "not",     type: "keyword", detail: "Negate a clause" },
  { label: "or",      type: "keyword", detail: "Disjunction of clauses" },
  { label: "and",     type: "keyword", detail: "Conjunction of clauses" },
  { label: "in",      type: "keyword", detail: "Unify variable with list elements" },
  { label: "null",    type: "keyword", detail: "Null literal" },
  { label: "true",    type: "keyword", detail: "Boolean true" },
  { label: "false",   type: "keyword", detail: "Boolean false" },
  { label: "default", type: "keyword", detail: "Default value for column" },
  { label: "none",    type: "keyword", detail: "Assert no rows exist" },
  { label: "some",    type: "keyword", detail: "Assert at least one row exists" },
];
```

### 8.3 Context-Dependent Completion Dispatcher

```typescript
// src/complete.ts (continued)

function getCompletionsForContext(
  ctx: CozoContext,
  currentWord: string
): CozoCompletion[] {
  switch (ctx) {
    case "system_op":
      return SYSTEM_OPS;

    case "query_option":
      return QUERY_OPTIONS;

    case "algorithm":
      return ALGORITHMS;

    case "rule_head":
      // In rule head, offer aggregation operators (with parentheses)
      return AGGREGATION_OPS.map(c => ({
        ...c,
        label: c.label,
        apply: c.label + "(",  // Auto-insert opening paren
      }));

    case "relation_spec":
      return COL_TYPES;

    case "function_arg":
    case "rule_body":
    case "general":
      // Offer everything: functions, keywords, aggregations, algorithms
      return [
        ...FUNCTIONS.map(c => ({
          ...c,
          apply: c.label + "(",
          boost: 2,  // Functions first
        })),
        ...KEYWORDS,
        ...AGGREGATION_OPS.map(c => ({
          ...c,
          apply: c.label + "(",
          boost: 1,
        })),
        ...ALGORITHMS.map(c => ({
          ...c,
          apply: c.label + "(",
          boost: 0,
        })),
      ];

    default:
      return [];
  }
}
```

### 8.4 Dynamic Completions: User-Defined Relations

Like the Python TUI's `extract_relations()`, we scan the document for relation names:

```typescript
// src/complete.ts (addition)

function extractUserRelations(state: EditorState): CozoCompletion[] {
  const text = state.doc.toString();
  const relations = new Set<string>();

  // Find :create/:put/:rm patterns
  for (const match of text.matchAll(/:(create|put|rm|replace|ensure)\s+(\w[\w.]*)/g)) {
    relations.add(match[2]);
  }
  // Find *rel patterns
  for (const match of text.matchAll(/\*(\w[\w.]*)/g)) {
    relations.add(match[1]);
  }

  return Array.from(relations).map(name => ({
    label: name,
    type: "variable",
    detail: "User relation",
    boost: 3,  // User relations ranked highest
  }));
}
```

---

## 9. Part D: Building the Web UI Shell

### 9.1 Project Setup

```bash
npm create vite@latest cozo-webui -- --template react-ts
cd cozo-webui
npm install @codemirror/state @codemirror/view @codemirror/commands
npm install @codemirror/language @codemirror/autocomplete
npm install @codemirror/search @codemirror/lint
npm install @lezer/lr @lezer/highlight
# Install our language package (local link during development)
npm install ../lang-cozoscript
```

### 9.2 Application Layout

```
┌────────────────────────────────────────────────────────────────┐
│  CozoScript Editor    [Run (Ctrl+Enter)]  [Examples]  [Theme] │
├──────────────────────────────────────┬─────────────────────────┤
│                                      │                         │
│                                      │  Examples               │
│  CodeMirror Editor                   │  > 01. Hello World      │
│  (syntax highlighting,               │    02. Basic Query      │
│   autocomplete, folding)             │    03. Aggregation      │
│                                      │    04. Recursive Path   │
│                                      │    05. Shortest Path    │
│                                      │    06. PageRank         │
│                                      │    ...                  │
│                                      │                         │
├──────────────────────────────────────┴─────────────────────────┤
│                                                                │
│  Output Panel                                                  │
│  (query results as table, parse feedback, errors)              │
│                                                                │
└────────────────────────────────────────────────────────────────┘
```

### 9.3 React Component Structure

```typescript
// src/App.tsx
import { useState, useRef, useCallback } from "react";
import { CozoEditor } from "./components/CozoEditor";
import { OutputPanel } from "./components/OutputPanel";
import { ExampleBrowser } from "./components/ExampleBrowser";
import { Toolbar } from "./components/Toolbar";
import { EXAMPLES } from "./data/examples";
import "./App.css";

export default function App() {
  const [output, setOutput] = useState<string>("Welcome to CozoScript Editor!");
  const [showExamples, setShowExamples] = useState(true);
  const editorRef = useRef<{ getValue: () => string; setValue: (s: string) => void }>(null);

  const handleRun = useCallback(() => {
    const code = editorRef.current?.getValue() || "";
    // Parse and/or execute the query
    // (See Part E for CozoDB integration)
    setOutput(`Parsed: ${code.split('\n').length} lines`);
  }, []);

  const handleLoadExample = useCallback((code: string) => {
    editorRef.current?.setValue(code);
  }, []);

  return (
    <div className="app">
      <Toolbar
        onRun={handleRun}
        onToggleExamples={() => setShowExamples(!showExamples)}
      />
      <div className="main-content">
        <CozoEditor ref={editorRef} />
        {showExamples && (
          <ExampleBrowser
            examples={EXAMPLES}
            onSelect={handleLoadExample}
          />
        )}
      </div>
      <OutputPanel content={output} />
    </div>
  );
}
```

### 9.4 The CodeMirror Editor Component

```typescript
// src/components/CozoEditor.tsx
import { useEffect, useRef, forwardRef, useImperativeHandle } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { autocompletion, completionKeymap } from "@codemirror/autocomplete";
import { bracketMatching, foldGutter, syntaxHighlighting } from "@codemirror/language";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { cozoscript } from "lang-cozoscript";  // Our language package

interface EditorHandle {
  getValue: () => string;
  setValue: (value: string) => void;
}

export const CozoEditor = forwardRef<EditorHandle>((_, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);

  useImperativeHandle(ref, () => ({
    getValue: () => viewRef.current?.state.doc.toString() || "",
    setValue: (value: string) => {
      if (viewRef.current) {
        viewRef.current.dispatch({
          changes: {
            from: 0,
            to: viewRef.current.state.doc.length,
            insert: value,
          },
        });
      }
    },
  }));

  useEffect(() => {
    if (!containerRef.current) return;

    const state = EditorState.create({
      doc: '# Type your CozoScript query here\n?[] <- [["Hello", "CozoScript!"]]\n',
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        history(),
        bracketMatching(),
        closeBrackets(),
        foldGutter(),
        highlightSelectionMatches(),
        autocompletion({
          activateOnTyping: false,  // Require explicit trigger (like the TUI)
          maxRenderedOptions: 12,
        }),
        keymap.of([
          ...defaultKeymap,
          ...historyKeymap,
          ...closeBracketsKeymap,
          ...completionKeymap,
          ...searchKeymap,
        ]),
        cozoscript(),  // Our language extension: parser + highlighting + autocomplete
      ],
    });

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });

    viewRef.current = view;

    return () => view.destroy();
  }, []);

  return <div ref={containerRef} className="editor-container" />;
});
```

### 9.5 Example Browser Component

Port the 15 examples from `cozo_tui.py`:

```typescript
// src/data/examples.ts
export interface Example {
  name: string;
  code: string;
  desc: string;
}

export const EXAMPLES: Example[] = [
  {
    name: "01. Hello World",
    code: '?[] <- [["Hello", "World", "from CozoScript!"]]',
    desc: "A simple constant rule returning a greeting",
  },
  {
    name: "02. Basic Query",
    code: '?[name, age] := *person{name, age}, age > 18\n:limit 10',
    desc: "Query a stored relation with a filter",
  },
  // ... port all 15 examples from cozo_tui.py EXAMPLES list
];
```

```typescript
// src/components/ExampleBrowser.tsx
import { useState } from "react";
import { Example } from "../data/examples";

export function ExampleBrowser({
  examples,
  onSelect,
}: {
  examples: Example[];
  onSelect: (code: string) => void;
}) {
  const [selected, setSelected] = useState(0);

  return (
    <div className="example-browser">
      <h3>Examples</h3>
      <ul>
        {examples.map((ex, i) => (
          <li
            key={i}
            className={i === selected ? "selected" : ""}
            onClick={() => {
              setSelected(i);
              onSelect(ex.code);
            }}
          >
            <span className="name">{ex.name}</span>
            <span className="desc">{ex.desc}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

---

## 10. Part E: Connecting to CozoDB

### 10.1 Options

CozoDB can run in the browser via WebAssembly or as an HTTP API server.

**Option A: CozoDB WASM (fully client-side)**

```bash
npm install cozo-lib-wasm
```

```typescript
import init, { CozoDb } from "cozo-lib-wasm";

await init();
const db = CozoDb.new();

// Run a query
const result = db.run("?[] <- [[1, 2, 3]]", "");
const parsed = JSON.parse(result);
// parsed.ok === true, parsed.rows, parsed.headers
```

**Option B: CozoDB HTTP API (server-side)**

```typescript
async function runQuery(query: string): Promise<QueryResult> {
  const response = await fetch("http://localhost:9070/text-query", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ script: query, params: {} }),
  });
  return response.json();
}
```

### 10.2 Parse-Only Mode (No Backend)

Even without CozoDB, the editor can provide parse feedback using the Lezer parser:

```typescript
import { parser } from "lang-cozoscript";

function parseQuery(code: string): ParseResult {
  const tree = parser.parse(code);
  let errors: { from: number; to: number; message: string }[] = [];

  tree.iterate({
    enter(node) {
      if (node.type.isError) {
        errors.push({
          from: node.from,
          to: node.to,
          message: `Syntax error at position ${node.from}`,
        });
      }
    },
  });

  return {
    hasErrors: errors.length > 0,
    errors,
    nodeCount: countNodes(tree),
  };
}
```

---

## 11. Implementation Plan and Milestones

### Phase 1: Lezer Grammar (Week 1-2)

1. **Set up lang-cozoscript package** with build tooling
2. **Port tokens block** -- identifiers, numbers, strings, comments, operators
3. **Port top-level structure** -- source_file, system_ops, query_blocks
4. **Port rule definitions** -- inline, fixed, constant rules
5. **Port expression system** -- operator precedence, functions, specials
6. **Port query options** -- all 13 query option types
7. **Test against all 8 example files** -- ensure zero parse errors
8. **Handle edge cases** -- raw strings (external tokenizer), keyword/identifier ambiguity

### Phase 2: Syntax Highlighting (Week 2-3)

1. **Define styleTags mapping** -- port NODE_STYLE_MAP
2. **Create Catppuccin theme** -- port STYLE from cozo_tui.py
3. **Test highlighting** visually against TUI screenshots
4. **Add indentation rules** -- auto-indent in braces, brackets
5. **Add code folding** -- fold braced queries, list literals

### Phase 3: Autocomplete (Week 3-4)

1. **Port completion data** -- all 7 completion lists + metadata
2. **Implement context detection** -- using parse tree + text patterns
3. **Wire into CodeMirror autocompletion** -- CompletionSource
4. **Add user-defined relation tracking** -- scan document for `:create`/`*rel`
5. **Test all context scenarios** -- system ops, query options, algorithms, etc.

### Phase 4: Web UI Shell (Week 4-5)

1. **Set up Vite + React project** (or plain HTML/JS)
2. **Create editor component** with all extensions
3. **Create output panel** with parse feedback
4. **Create example browser** with all 15 examples
5. **Create toolbar** with run, examples toggle, theme toggle
6. **Style the application** (Catppuccin dark theme)
7. **Add keyboard shortcuts** (Ctrl+Enter to run, Ctrl+Space for completions)

### Phase 5: CozoDB Integration (Week 5-6, Optional)

1. **Integrate cozo-lib-wasm** for client-side query execution
2. **Display query results** as formatted table
3. **Show errors** with line highlighting
4. **Add query history** (localStorage)

---

## 12. Testing Strategy

### 12.1 Grammar Tests

- **Unit tests**: Parse each grammar rule in isolation with minimal input
- **Corpus tests**: Parse all 8 example files end-to-end (zero errors)
- **Error recovery tests**: Ensure partial/invalid queries produce partial trees (not crashes)
- **Fuzz tests**: Generate random combinations of tokens and verify no parser crashes

### 12.2 Highlighting Tests

- **Visual comparison**: Screenshot the web editor alongside the TUI, verify colors match
- **Coverage check**: Ensure every node type in the grammar has a highlighting rule

### 12.3 Autocomplete Tests

- **Context detection tests**: For each CozoContext type, provide cursor position and verify correct context
- **Completion content tests**: For each context, verify the correct completion list is returned
- **Prefix filtering tests**: Type partial words and verify filtering works

### 12.4 Integration Tests

- **End-to-end**: Load each example, verify it highlights correctly, trigger autocomplete at various positions
- **Browser tests**: Test in Chrome, Firefox, Safari

---

## 13. File and Directory Layout

```
lang-cozoscript/
  package.json
  rollup.config.js
  src/
    cozoscript.grammar      ← Lezer grammar (ported from grammar.js)
    tokens.ts                ← External tokenizer (raw strings)
    parser.js                ← Generated parser (build output)
    parser.terms.js          ← Generated token constants
    highlight.ts             ← styleTags mapping
    theme.ts                 ← Catppuccin theme
    complete.ts              ← Autocomplete provider
    completions-data.ts      ← Completion lists and metadata
    index.ts                 ← Main entry: cozoscript() function
  test/
    test-parser.js           ← Grammar tests
    test-highlight.js        ← Highlighting tests
    test-complete.js         ← Autocomplete tests
  dist/                      ← Build output

cozo-webui/
  package.json
  vite.config.ts
  index.html
  src/
    App.tsx                  ← Main application
    App.css                  ← Global styles
    components/
      CozoEditor.tsx         ← CodeMirror wrapper
      OutputPanel.tsx        ← Query output display
      ExampleBrowser.tsx     ← Example sidebar
      Toolbar.tsx            ← Toolbar with actions
    data/
      examples.ts            ← 15 CozoScript examples
    hooks/
      useCozoDB.ts           ← CozoDB WASM/HTTP hook
```

---

## Appendix A: Complete CozoScript Language Reference

### Operator Precedence (Highest to Lowest)

| Level | Operators | Associativity |
|---|---|---|
| 1 (highest) | `-` (unary), `!` | Prefix |
| 2 | `^` | Right |
| 3 | `*`, `/` | Left |
| 4 | `+`, `-`, `++` | Left |
| 5 | `~` (coalesce) | Left |
| 6 | `==`, `!=` | Left |
| 7 | `%` | Left |
| 8 | `>=`, `<=`, `>`, `<` | Left |
| 9 | `&&` | Left |
| 10 (lowest) | `\|\|` | Left |

### Complete Function List

**Math**: `abs`, `signum`, `floor`, `ceil`, `round`, `exp`, `exp2`, `ln`, `log2`, `log10`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `atan2`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh`, `sqrt`, `cbrt`, `hypot`, `haversine`, `haversine_deg_input`, `deg_to_rad`, `rad_to_deg`

**Comparison**: `eq`, `neq`, `gt`, `ge`, `lt`, `le`

**Arithmetic**: `add`, `sub`, `mul`, `div`, `minus`, `pow`, `mod`

**Boolean**: `and`, `or`, `negate`, `assert`

**String**: `length`, `concat`, `str_includes`, `lowercase`, `uppercase`, `trim`, `trim_start`, `trim_end`, `starts_with`, `ends_with`, `unicode_normalize`, `chars`, `from_substrings`, `split`, `slice`, `str_replace`

**List**: `list`, `get`, `first`, `last`, `append`, `prepend`, `reverse`, `zip`, `flatten`, `compact`, `take`, `drop`, `chunks`, `chunks_exact`, `windows`, `difference`, `sorted`, `sort_by`

**Binary**: `bit_and`, `bit_or`, `bit_xor`, `bit_not`, `bit_shift_left`, `bit_shift_right`, `encode_base64`, `decode_base64`

**Type**: `to_int`, `to_float`, `to_string`, `to_bool`, `to_uuid`, `is_null`, `is_int`, `is_float`, `is_finite`, `is_infinite`, `is_nan`, `is_num`, `is_bytes`, `is_list`, `is_string`, `is_uuid`, `coalesce`, `null_if`

**Random**: `rand_float`, `rand_bernoulli`, `rand_int`, `rand_choose`, `rand_uuid_v1`, `rand_uuid_v4`

**Regex**: `regex_matches`, `regex_replace`, `regex_replace_all`, `regex_extract`, `regex_extract_first`

**Timestamp**: `now`, `format_timestamp`, `parse_timestamp`

**Special forms**: `try`, `if`, `cond`

---

## Appendix B: Tree-Sitter to Lezer Translation Cheat Sheet

| Tree-sitter Pattern | Lezer Equivalent | Notes |
|---|---|---|
| `seq(a, b, c)` | `a b c` | Juxtaposition |
| `choice(a, b, c)` | `a \| b \| c` | Alternatives |
| `repeat(x)` | `x*` | Zero or more |
| `repeat1(x)` | `x+` | One or more |
| `optional(x)` | `x?` | Optional |
| `token(seq(...))` | `@tokens { ... }` | Atomic token |
| `prec(n, x)` | `@precedence { ... }` + `!name` | Named precedence |
| `prec.left(n, x)` | `@left` in precedence | Left associative |
| `prec.right(n, x)` | `@right` in precedence | Right associative |
| `field('name', x)` | Use meaningful node type names | No direct equivalent |
| `token.immediate(x)` | Inline in `@tokens` | No whitespace between |
| `alias(x, name)` | `name { x }` | Named wrapper |
| `extras: [/\s/, comment]` | `@skip { space \| Comment }` | Skip whitespace |
| `word: $.identifier` | `@specialize<Identifier, "kw">` | Keyword extraction |
| `conflicts: [[a, b]]` | `@precedence` or manual refactoring | Ambiguity resolution |

### Key Differences to Watch For

1. **Tokens are separate**: In Lezer, tokens live in `@tokens {}` and cannot reference non-token rules. In tree-sitter, any rule can be a token via `token()`.

2. **No inline regex**: Lezer uses character classes (`$[a-z]`) instead of regex (`/[a-z]/`). No `*`, `+`, `?` inside token character classes -- use repetition at the rule level.

3. **Keyword handling**: Tree-sitter's `word` + keyword strings → Lezer's `@specialize`/`@extend`. This is the biggest conceptual difference.

4. **Error recovery**: Lezer handles errors automatically with its GLR-like recovery. You don't need to explicitly handle errors in the grammar.

5. **No `conflicts`**: Lezer's `@precedence` replaces tree-sitter's `conflicts` array. If you have genuine ambiguities, you may need to refactor the grammar.

---

## References

- **CozoScript Manual**: https://docs.cozodb.org/en/latest/manual.html
- **CodeMirror 6 Documentation**: https://codemirror.net/docs/
- **Lezer Parser System**: https://lezer.codemirror.net/docs/
- **Lezer Grammar Reference**: https://lezer.codemirror.net/docs/guide/
- **CodeMirror Language Support Guide**: https://codemirror.net/docs/guide/#language-support
- **CodeMirror Autocomplete Reference**: https://codemirror.net/docs/ref/#autocomplete
- **Example: lang-javascript** (Lezer reference implementation): https://github.com/lezer-parser/javascript
- **Example: lang-sql** (CodeMirror SQL support): https://github.com/codemirror/lang-sql
- **Tree-sitter grammar source**: `tree-sitter-cozoscript/grammar.js` in this repo
- **Python TUI source**: `cozo_tui/cozo_tui.py` in this repo
- **CozoScript examples**: `cozo_examples/*.cozo` in this repo
