---
Title: Lezer Grammar Testing and Debugging Guide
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
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/lang-cozoscript/test/test-parser.mjs
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/lang-cozoscript/test/debug-tree.mjs
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/lang-cozoscript/test/verify-tree.mjs
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/lang-cozoscript/test/check-highlighting.mjs
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/lang-cozoscript/test/inspect-node.mjs
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/lang-cozoscript/src/cozoscript.grammar
    - /home/manuel/code/wesen/2026-02-24--cozoscript-treesitter-autocomplete/lang-cozoscript/src/highlight.js
ExternalSources:
    - https://lezer.codemirror.net/docs/
    - https://codemirror.net/docs/ref/#language
Summary: "Practical guide to testing and debugging Lezer grammars, styleTags highlighting, and CodeMirror language extensions, with ready-to-run CLI scripts and investigation patterns discovered during the CozoScript grammar port."
LastUpdated: 2026-03-19T15:02:28.945047002-04:00
WhatFor: "Debugging when syntax highlighting or parsing doesn't work as expected"
WhenToUse: "When modifying the Lezer grammar, styleTags, or theme, and things don't look right"
---

# Lezer Grammar Testing and Debugging Guide

## Goal

This document provides a practical toolkit for testing and debugging Lezer grammars and CodeMirror syntax highlighting. It captures the scripts, one-liners, investigation patterns, and hard-won lessons from porting the CozoScript tree-sitter grammar to Lezer. Every script is in `lang-cozoscript/test/` and can be run directly.

## Context

The debugging workflow has three layers, and problems at each layer produce different symptoms:

```
Layer 1: Grammar (cozoscript.grammar)
  Does the input parse without errors?
  Are the right node types produced?
                    │
                    ▼
Layer 2: styleTags (highlight.js)
  Does each node type get a highlight tag assigned?
  Do path selectors match the tree structure?
                    │
                    ▼
Layer 3: HighlightStyle (theme.js)
  Does each highlight tag map to a CSS color?
  Is the theme loaded in the editor?
```

When something isn't highlighted, you need to determine which layer is broken. The tools below help you do that.

## Tool Inventory

All scripts live in `lang-cozoscript/test/`. Run them from the `lang-cozoscript/` directory.

| Script | Purpose | When to use |
|---|---|---|
| `test-parser.mjs` | Parse all examples, report errors | After any grammar change |
| `verify-tree.mjs` | Assert specific node types exist | After grammar refactoring |
| `debug-tree.mjs` | Print full parse tree for one query | When investigating a specific parse |
| `check-highlighting.mjs` | Show which tokens get which CSS classes | When highlighting looks wrong |
| `inspect-node.mjs` | Show node properties (id, props, children) | When styleTags doesn't match |

### Quick start: the full check pipeline

```bash
cd lang-cozoscript

# 1. Recompile grammar after changes
npx lezer-generator src/cozoscript.grammar -o src/parser.js

# 2. Check for parse errors across all examples
node test/test-parser.mjs

# 3. Verify expected node types are present
node test/verify-tree.mjs

# 4. Check highlighting coverage
node test/check-highlighting.mjs

# 5. Rebuild the package for the web UI
npx rollup -c

# 6. Clear Vite cache (CRITICAL — Vite caches pre-bundled deps)
cd ../cozo-webui && rm -rf node_modules/.vite && npx vite
```

## Script Details

### test-parser.mjs — Bulk Parse Validation

Parses all 8 example files from `cozo_examples/` plus 20 inline test cases. Reports any parse errors with position and context.

```bash
node test/test-parser.mjs
```

Output:
```
OK:   01_basic.cozo - # Hello world
OK:   01_basic.cozo - # Simple query on stored relation
...
OK:   inline - hello world
OK:   inline - basic filter
...
Total: 88, Passed: 88, Failed: 0
```

**When a test fails**, the output shows the error position and surrounding text. The position is a byte offset into the query — use it to find the exact character that confused the parser.

### verify-tree.mjs — Structural Assertions

Tests that specific node types appear in the parse tree. This catches regressions where a grammar change accidentally makes a node type anonymous or removes it.

```bash
node test/verify-tree.mjs
```

Each test specifies expected node types:
```javascript
checkTree("query option :limit",
  '?[x] := *t[x]\n:limit 10',
  ["OptLimit", "QueryOptionLimit", "Integer"]
);
```

**When a test fails**, the script prints the tree (up to 4 levels deep) so you can see what nodes ARE present.

### debug-tree.mjs — Full Tree Dump

Prints the complete parse tree for the hardcoded query. Edit the `code` variable at the top to inspect any query.

```bash
node test/debug-tree.mjs
```

Output:
```
BareQuery [0-154]
  RuleDef [0-137]
    InlineRule [0-137]
      RuleHead [0-33]
        EntryMarker [0-1] "?"
        Identifier [2-6] "name"
      Assign [34-36] ":="
      ...
```

**Pro tip**: The web UI also has a "Parse Tree" button that shows the same tree in the browser, which is faster for interactive exploration.

### check-highlighting.mjs — Highlighting Coverage

The most important coverage tool. It shows what CSS class each token receives from the `styleTags` + `classHighlighter` pipeline, and reports tokens that receive NO highlighting.

```bash
# Default examples covering all construct types
node test/check-highlighting.mjs

# Specific query
node test/check-highlighting.mjs '?[dept, count(emp)] := *staff{dept, emp}'

# Specific file
node test/check-highlighting.mjs --file ../cozo_examples/03_graph_algorithms.cozo

# All example files
node test/check-highlighting.mjs --all
```

Output:
```
── basic query with :limit ──
Code: ?[name, age] := *person{name, age}, age > 18\n:limit 10

Highlighted:
     0-1   "?"                       tok-variableName2
     2-6   "name"                    tok-variableName tok-definition
    13-15  ":="                      tok-operator
    17-23  "person"                  tok-variableName2
    40-41  ">"                       tok-operator
    42-44  "18"                      tok-number
    45-51  ":limit"                  tok-keyword
    52-54  "10"                      tok-number

NOT highlighted (missing styleTags):
    16-16  "*"                       node=*
```

**The "NOT highlighted" section is the key output.** It tells you exactly which tokens are missing from your `styleTags` configuration, along with their node type name so you know what to add.

**Important limitation**: `classHighlighter` is not a full representation of CodeMirror's final `HighlightStyle`. For modified tags like `t.standard(t.function(t.variableName))`, it may collapse the output to a more generic class such as `tok-variableName`. If coverage looks right but the browser color still seems wrong, verify the real editor class with `highlightingFor(...)` or inspect the DOM in the browser.

### inspect-node.mjs — Node Property Inspector

When `styleTags` doesn't match a node and you can't figure out why, this script shows the raw node properties including the `props` object where highlight tags are stored.

```bash
# Show all nodes
node test/inspect-node.mjs '?[count(x)] := *t[x]'

# Filter to specific node types
node test/inspect-node.mjs '?[count(x)] := *t[x]' --filter AggregationOp,count

# Check system op tokens
node test/inspect-node.mjs '::relations' --filter ColonColon
```

Output:
```
AggregationOp [2..7] "count"
  id=32  named=true  skipped=false  error=false
  props: (empty — no styleTags match)
  children: yes (first child: count)

count [2..7] "count"
  id=42  named=true  skipped=false  error=false
  props: (empty — no styleTags match)
  children: none (leaf node)
```

**If `props` is empty**, the `styleTags` entry for that node name is not being matched. Common reasons:
- The name in `styleTags` doesn't match the node's `type.name`
- The node is a child of a non-leaf, and `styleTags` only applies to leaves (the highlighting system walks from root to leaf, and the last matching tag wins)
- The `@extend` keyword creates a new node type name that differs from what you put in `styleTags`

## Key Lezer Concepts for Debugging

### Named vs Anonymous Nodes

In Lezer, **capitalized** rule/token names produce named nodes visible in the tree; **lowercase** names are anonymous and invisible.

```
// Grammar:
RuleName { Identifier }    // RuleName appears in tree ✓
ruleName { Identifier }    // ruleName is INVISIBLE     ✗

// Tokens:
QueryOptionLimit { ":limit" }  // Appears in tree ✓
qlimit { ":limit" }            // INVISIBLE              ✗
```

**Symptom**: You add a `styleTags` entry for `qlimit` but nothing gets highlighted.
**Fix**: Capitalize the token name to `QueryOptionLimit`.

**How to detect**: Run `inspect-node.mjs` and look for the node. If it doesn't appear, it's anonymous.

### styleTags Only Applies to Leaf Nodes

`styleTags` tags propagate from parent to child, but only the **leaf node** (the actual rendered text) receives the final CSS class. If a parent node and its child leaf both have tags, the child wins.

```
// This DOESN'T work:
  FunctionName: t.function(t.variableName)
// Because FunctionName contains Identifier, and Identifier is the leaf.
// Identifier has its own tag (t.variableName), which wins.

// This WORKS:
  "FunctionName/Identifier": t.function(t.variableName)
// Path selector targets Identifier specifically when inside FunctionName.
```

**Symptom**: A parent node has the right tag, but the text uses the generic `Identifier` color.
**Fix**: Use path selector: `"Parent/Child"` or `"Parent/..."` for all descendants.

### @extend vs @specialize Keywords

Both create keyword node types from Identifier matches, but they behave differently:

```
kw<term>  { @specialize[@name={term}]<Identifier, term> }  // REPLACES Identifier
ckw<term> { @extend[@name={term}]<Identifier, term> }      // ADDS alternative to Identifier
```

`@specialize` keywords (like `true`, `false`, `null`, `not`, `or`) can be targeted directly:
```javascript
"not or and in": t.keyword    // Works — these are @specialize
```

`@extend` keywords (like `count`, `min`, `PageRank`) create node types with their literal name. They CAN be targeted by name in `styleTags`:
```javascript
"count sum min max": t.keyword  // Targets the @extend keyword nodes
```

**However**, the node is nested inside its parent rule (e.g., `AggregationOp > count`). If `AggregationOp` doesn't have a `styleTags` entry but `Identifier` does, and the `@extend` keyword node doesn't have one either, then... the node may inherit the `Identifier` tag or get nothing.

**Investigation pattern**:
```bash
node test/inspect-node.mjs '?[count(x)] := *t[x]' --filter count,AggregationOp
```
Check if `props` is empty. If so, your `styleTags` key doesn't match the node name.

### The Vite Cache Problem

Vite pre-bundles dependencies for performance. When you change `lang-cozoscript` (a `file:` dependency), Vite **does not** automatically detect the change. You will see stale highlighting.

```bash
# ALWAYS do this after rebuilding lang-cozoscript:
cd cozo-webui
rm -rf node_modules/.vite
npx vite
```

**Symptom**: You fixed the grammar/highlighting, tests pass, but the browser still shows the old colors.
**Fix**: Delete `node_modules/.vite` and restart the dev server.

### Token Precedence in @tokens

When two token rules can match the same input, the one listed first in `@precedence` wins. This is critical for:

| Ambiguity | Correct winner | Why |
|---|---|---|
| `3.14` | `Float` over `Integer` | Float is longer match |
| `::relations` | `ColonColon` over `:` | Two-char operator before one-char |
| `<=` | `<=` over `<` then `=` | Multi-char before single-char |
| `:limit` | `QueryOptionLimit` over `:` | Keyword token before punctuation |
| `:ensure_not` | `QueryOptionEnsureNot` over `QueryOptionEnsure` | Longer match first |

```
@tokens {
  @precedence {
    Float, Integer,                    // Float before Integer
    ColonColon, Assign,                // :: before :, := before :
    QueryOptionEnsureNot, QueryOptionEnsure,  // longer before shorter
    ...
  }
}
```

**Symptom**: `:limit` tokenizes as `:` + `limit` (two separate tokens) instead of one `QueryOptionLimit` token.
**Fix**: Ensure `QueryOptionLimit` appears before `:` in the `@precedence` block.

## Common Debugging Workflows

### "This token isn't highlighted"

```bash
# 1. Is the token parsed correctly?
node test/debug-tree.mjs  # (edit code variable first)

# 2. What CSS class does it get?
node test/check-highlighting.mjs 'your query here'

# 3. If "NOT highlighted" — what node type is it?
#    Add a styleTags entry for that node type.

# 4. If highlighted but wrong color — check theme.js
#    The class name (e.g., tok-keyword) maps to a tag (e.g., t.keyword)
#    which maps to a CSS rule in cozoHighlightStyle.
```

### "The parse tree structure looks wrong"

```bash
# 1. Print the full tree
node -e "
import { parser } from './src/parser.js';
const tree = parser.parse('your query');
const c = tree.cursor();
do {
  const indent = '  '.repeat(0);
  console.log(c.type.name, c.from, c.to, c.type.isAnonymous ? 'ANON' : '');
} while (c.next());
"

# 2. Check if the grammar compiles without warnings
npx lezer-generator src/cozoscript.grammar -o src/parser.js

# 3. Run the full test suite
node test/test-parser.mjs
```

### "I changed the grammar but nothing changed in the browser"

```bash
# 1. Recompile grammar
npx lezer-generator src/cozoscript.grammar -o src/parser.js

# 2. Rebuild package
npx rollup -c

# 3. Clear Vite cache (THIS IS THE STEP PEOPLE FORGET)
cd ../cozo-webui
rm -rf node_modules/.vite

# 4. Restart dev server
npx vite
```

### "styleTags entry doesn't match a node"

```bash
# 1. Check exactly what the node is named
node test/inspect-node.mjs 'your query' --filter NodeTypeName

# 2. Check if it's a leaf (styleTags only applies to leaves)
#    If it has children, use path selector: "Parent/Leaf"

# 3. Check if it's anonymous (lowercase in grammar)
#    If anonymous, capitalize it in the grammar

# 4. Check if it's an @extend keyword
#    @extend keywords get their own node names (e.g., "count", "min")
#    which are different from the parent rule name (e.g., "AggregationOp")
```

## One-Liner Recipes

### Show all unique node types in a parse tree

```bash
node -e "
import { parser } from './src/parser.js';
const tree = parser.parse('YOUR CODE HERE');
const types = new Set();
const c = tree.cursor();
do { types.add(c.type.name); } while (c.next());
console.log([...types].sort().join('\n'));
"
```

### Check if a specific node type exists

```bash
node -e "
import { parser } from './src/parser.js';
const tree = parser.parse('YOUR CODE HERE');
const c = tree.cursor();
let found = false;
do { if (c.type.name === 'QueryOptionLimit') found = true; } while (c.next());
console.log(found ? 'FOUND' : 'NOT FOUND');
"
```

### Dump parser.terms.js for token IDs

```bash
grep -E "^  \w+ = " src/parser.terms.js | sort
```

### Check which styleTags entries are defined

```bash
node -e "
import { cozoHighlighting } from './src/highlight.js';
console.log(cozoHighlighting);
"
```

### Test highlighting for a single token

```bash
node -e "
import { parser } from './src/parser.js';
import { cozoHighlighting } from './src/highlight.js';
import { classHighlighter, highlightTree } from '@lezer/highlight';
const p = parser.configure({ props: [cozoHighlighting] });
const tree = p.parse(':limit 10');
highlightTree(tree, classHighlighter, (from, to, cls) => {
  console.log(from, to, JSON.stringify(':limit 10'.slice(from, to)), cls);
});
"
```

## Lessons Learned (Pitfalls)

1. **Always capitalize token names** in `@tokens {}` if you want to target them with `styleTags`. Lowercase = anonymous = invisible.

2. **`cursor.firstChild()` moves the cursor** as a side effect. Never call it in a conditional/ternary and then call it again. Store the result: `const hasKids = cursor.firstChild();`

3. **`@extend` keywords** create leaf nodes with their literal name (`count`, `min`, `PageRank`), NOT the parent rule name (`AggregationOp`). Target them by their literal name or with a path selector.

4. **Vite caches everything**. After changing `lang-cozoscript`, always `rm -rf node_modules/.vite` in the webui before restarting.

5. **Path selectors** in `styleTags` use `/` for direct child and `/...` for any descendant. The **leaf always wins** — so `"FunctionName/Identifier"` overrides the generic `Identifier` entry for identifiers inside function names.

6. **Token `@precedence`** in `@tokens {}` resolves tokenizer ambiguities. Longer matches should come first. Multi-char operators before single-char. This is completely separate from the expression-level `@precedence` for operator binding.

7. **`highlightTree()` + `classHighlighter`** is a coverage tool, not the final ground truth for modified tags. It is excellent for finding missing `styleTags`, but it may collapse `standard(...)`, `function(...)`, or similar tag compositions to a more generic `tok-*` class. If a token has the right tag but the wrong browser color, check the built package, clear Vite's cache, and inspect the actual editor classes.

## Related

- Design doc: `design-doc/01-cozoscript-web-ui-complete-design-and-implementation-guide.md`
- Diary: `reference/01-diary.md`
- Grammar source: `lang-cozoscript/src/cozoscript.grammar`
- Highlight config: `lang-cozoscript/src/highlight.js`
- Theme: `lang-cozoscript/src/theme.js`
- Lezer docs: https://lezer.codemirror.net/docs/
- CodeMirror language guide: https://codemirror.net/docs/guide/#language-support
