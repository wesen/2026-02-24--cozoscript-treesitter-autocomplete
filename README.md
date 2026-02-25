# CozoScript Tree-sitter Grammar + TUI

A complete tree-sitter grammar for CozoScript (the query language of CozoDB), paired with a terminal-based editor featuring syntax highlighting and context-aware tab-complete autocomplete.

## Project Structure

```
tree-sitter-cozoscript/
  grammar.js          # Tree-sitter grammar definition
  src/parser.c        # Generated C parser (31,000+ lines)
  src/grammar.json    # Grammar JSON for tree-sitter
  cozoscript.so       # Compiled shared library
  package.json        # Node.js package config

cozo_tui/
  cozo_tui.py         # Full TUI application (Python + prompt_toolkit)

cozo_examples/
  01_basic.cozo              # Basic inline rules and stored relation queries
  02_aggregations.cozo       # Aggregation operators (count, sum, mean, etc.)
  03_graph_algorithms.cozo   # Fixed rules: PageRank, BFS, Dijkstra, etc.
  04_recursive.cozo          # Recursive rules (transitive closure, paths)
  05_stored_relations.cozo   # :create, :put, :rm, :replace, :yield
  06_functions.cozo          # Built-in functions (math, string, list, etc.)
  07_system_ops.cozo         # System operations (::relations, ::columns, etc.)
  08_complex_queries.cozo    # Real-world complex queries

screenshots/                 # 40+ screenshots of TUI in action
```

## Grammar Coverage

The tree-sitter grammar covers the full CozoScript language:

| Construct | Syntax | Example |
|-----------|--------|---------|
| Inline rule | `:=` | `?[a] := *rel[a]` |
| Constant rule | `<-` | `?[a] <- [[1], [2]]` |
| Fixed rule | `<~` | `?[] <~ PageRank(*edge[])` |
| Stored relation (bracket) | `*rel[...]` | `*person[name, age]` |
| Stored relation (brace) | `*rel{...}` | `*person{name, age: a}` |
| Aggregation | `agg(var)` | `count(emp)`, `sum(salary)` |
| Query options | `:option` | `:limit 10`, `:sort -score` |
| Stored ops | `:op` | `:create`, `:put`, `:rm` |
| System ops | `::op` | `::relations`, `::columns rel` |
| Negation | `not` | `not *banned[user]` |
| Disjunction | `or` | `a = 1 or a = 2` |
| Recursion | self-reference | `path[a,b] := path[a,c], *edge[c,b]` |

## TUI Features

- **Tree-sitter syntax highlighting**: keywords, operators, strings, numbers, comments all colored
- **Context-aware autocomplete**: completions change based on cursor position
  - After `::` — system operations (::relations, ::columns, ::running, etc.)
  - After `:` — query options (:limit, :sort, :put, :create, :rm, etc.)
  - After `<~` — graph algorithms (PageRank, BFS, Dijkstra, etc.)
  - In rule head `[...]` — aggregation operators (count, sum, mean, etc.)
  - In rule body — built-in functions (abs, concat, str_includes, etc.)
- **Examples browser**: 15 built-in examples (Ctrl+E to open, up/down to navigate, Ctrl+L to load)
- **Parse feedback**: Ctrl+R shows parse tree analysis and detects syntax errors
- **History**: command history persisted across sessions

## Running the TUI

```bash
# Install dependencies
sudo pip3 install prompt_toolkit pygments

# Compile the grammar (requires gcc)
cd tree-sitter-cozoscript
gcc -shared -fPIC -o cozoscript.so src/parser.c -I src/

# Launch the TUI
python3 cozo_tui/cozo_tui.py
```

## Key Bindings

| Key | Action |
|-----|--------|
| Tab | Trigger autocomplete |
| Up/Down | Navigate completion list |
| Enter | Accept completion |
| Ctrl+R | Run/parse query |
| Ctrl+E | Open examples panel |
| Ctrl+L | Load selected example |
| Ctrl+Q / Ctrl+C | Quit |

## Grammar Test Results

All 8 example files parse without errors using the compiled tree-sitter parser.
