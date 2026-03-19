#!/usr/bin/env node
/**
 * Check what highlight classes the Lezer parser assigns to each token.
 * Uses @lezer/highlight's classHighlighter to show the CSS class each
 * token range receives after styleTags processing.
 *
 * Usage:
 *   node test/check-highlighting.mjs                        # default example
 *   node test/check-highlighting.mjs '?[x] := *t[x]'       # inline query
 *   node test/check-highlighting.mjs --file path/to/file.cozo
 *   node test/check-highlighting.mjs --all                  # all example files
 */

import { parser } from "../src/parser.js";
import { cozoHighlighting } from "../src/highlight.js";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configuredParser = parser.configure({ props: [cozoHighlighting] });

function checkHighlighting(label, code) {
  const tree = configuredParser.parse(code);
  const tokens = [];

  highlightTree(tree, classHighlighter, (from, to, classes) => {
    tokens.push({ from, to, text: code.slice(from, to), classes });
  });

  // Also find unhighlighted ranges (gaps)
  const highlighted = new Set();
  for (const t of tokens) {
    for (let i = t.from; i < t.to; i++) highlighted.add(i);
  }

  // Collect unhighlighted non-whitespace tokens
  const unhighlighted = [];
  const cursor = tree.cursor();
  do {
    // Only check leaf nodes
    if (!cursor.firstChild()) {
      const from = cursor.from;
      const to = cursor.to;
      const text = code.slice(from, to).trim();
      if (text && !highlighted.has(from)) {
        unhighlighted.push({
          from,
          to,
          text: code.slice(from, to),
          node: cursor.type.name,
        });
      }
    } else {
      cursor.parent();
    }
  } while (cursor.next());

  console.log(`\n── ${label} ──`);
  console.log(`Code: ${code.length > 80 ? code.slice(0, 77) + "..." : code}`);
  console.log();

  // Print highlighted tokens
  if (tokens.length > 0) {
    console.log("Highlighted:");
    for (const t of tokens) {
      const text = JSON.stringify(t.text).padEnd(25);
      console.log(`  ${String(t.from).padStart(4)}-${String(t.to).padEnd(4)} ${text} ${t.classes}`);
    }
  }

  // Print unhighlighted tokens
  if (unhighlighted.length > 0) {
    console.log();
    console.log("NOT highlighted (missing styleTags):");
    for (const t of unhighlighted) {
      const text = JSON.stringify(t.text).padEnd(25);
      console.log(`  ${String(t.from).padStart(4)}-${String(t.to).padEnd(4)} ${text} node=${t.node}`);
    }
  } else {
    console.log("\nAll non-whitespace tokens are highlighted.");
  }
}

// ── CLI handling ────────────────────────────────────

const args = process.argv.slice(2);

if (args.includes("--all")) {
  const exampleDir = path.join(__dirname, "../../cozo_examples");
  const files = fs.readdirSync(exampleDir).filter((f) => f.endsWith(".cozo"));
  for (const file of files) {
    const source = fs.readFileSync(path.join(exampleDir, file), "utf-8");
    const queries = source.split(/\n\n+/).filter((q) => {
      const trimmed = q.trim();
      return (
        trimmed &&
        !trimmed
          .split("\n")
          .every((l) => l.trim().startsWith("#") || l.trim() === "")
      );
    });
    for (const query of queries) {
      const firstLine = query.trim().split("\n")[0].slice(0, 50);
      checkHighlighting(`${file}: ${firstLine}`, query);
    }
  }
} else if (args.includes("--file")) {
  const fileIdx = args.indexOf("--file") + 1;
  const filePath = args[fileIdx];
  const source = fs.readFileSync(filePath, "utf-8");
  checkHighlighting(filePath, source);
} else if (args.length > 0 && !args[0].startsWith("-")) {
  checkHighlighting("inline", args[0]);
} else {
  // Default examples covering key constructs
  checkHighlighting(
    "basic query with :limit",
    '?[name, age] := *person{name, age}, age > 18\n:limit 10'
  );
  checkHighlighting(
    "aggregation with :sort",
    '?[dept, count(emp), sum(salary)] :=\n    *staff{dept, emp, salary}\n:sort -count(emp)'
  );
  checkHighlighting(
    "fixed rule (algorithm)",
    '?[node, rank] <~ PageRank(*edges[], theta: 0.85, iterations: 20)\n:sort -rank\n:limit 10'
  );
  checkHighlighting(
    "create relation",
    '?[a, b] <- [[1, "hello"]]\n:create t {a: Int => b: String}'
  );
  checkHighlighting("system op", "::relations");
  checkHighlighting("system op with arg", "::columns person");
  checkHighlighting(
    "function calls",
    '?[x, y, z] := *t[x], y = length(x), z = uppercase(x), starts_with(x, "A")'
  );
  checkHighlighting(
    "negation + disjunction",
    "?[x] := *a[x], not *b[x] or *c[x]"
  );
  checkHighlighting(
    "special forms",
    '?[x, y] := *t[x], y = if(x > 0, try(x / 0, null), "neg")'
  );
  checkHighlighting(
    "named rules",
    'active[id] := *user{id, status: "active"}\n?[id] := active[id]'
  );
  checkHighlighting(
    "braced query with :put",
    '{\n  ?[a] <- [[1, "one"]]\n  :put t {a => b}\n}'
  );
}
