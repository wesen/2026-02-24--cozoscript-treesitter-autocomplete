#!/usr/bin/env node
/**
 * Verify parse tree structure and highlighting for all CozoScript examples.
 * Walks the Lezer parse tree and checks:
 * 1. No error nodes
 * 2. All expected node types are present
 * 3. Named nodes appear where they should (not swallowed by anonymous parents)
 */

import { parser } from "../src/parser.js";
import { cozoHighlighting } from "../src/highlight.js";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const exampleDir = path.join(__dirname, "../../cozo_examples");

// Configure parser with highlighting props for tag resolution
const configuredParser = parser.configure({ props: [cozoHighlighting] });

let totalTests = 0;
let passed = 0;
let failed = 0;
const failures = [];

function printTree(tree, source, maxDepth = Infinity) {
  const lines = [];
  const cursor = tree.cursor();

  function walk(depth) {
    do {
      if (depth > maxDepth) continue;
      const from = cursor.from;
      const to = cursor.to;
      const name = cursor.type.name;
      const isAnon = name[0] !== name[0].toUpperCase() || name[0] === '"' || name[0] === "'";
      const isError = cursor.type.isError;
      const hasChildren = cursor.firstChild();

      const indent = "  ".repeat(depth);
      const text = source.slice(from, to);
      const snippet = text.length > 60
        ? text.slice(0, 57).replace(/\n/g, "\\n") + "..."
        : text.replace(/\n/g, "\\n");

      const leafText = hasChildren ? "" : ` "${snippet}"`;
      const marker = isError ? " !! ERROR" : isAnon ? " (anon)" : "";

      lines.push(`${indent}${name} [${from}..${to}]${leafText}${marker}`);

      if (hasChildren) {
        walk(depth + 1);
        cursor.parent();
      }
    } while (cursor.nextSibling());
  }

  // Print root
  const rootName = cursor.type.name;
  lines.push(`${rootName} [${cursor.from}..${cursor.to}]`);
  if (cursor.firstChild()) {
    walk(1);
  }

  return lines.join("\n");
}

function checkTree(label, source, expectedNodes, unexpectedNodes = []) {
  totalTests++;
  const tree = configuredParser.parse(source);

  // Collect all node types
  const nodeTypes = new Set();
  let errors = [];
  const cursor = tree.cursor();
  do {
    nodeTypes.add(cursor.type.name);
    if (cursor.type.isError) {
      errors.push({ from: cursor.from, to: cursor.to });
    }
  } while (cursor.next());

  const problems = [];

  if (errors.length > 0) {
    problems.push(`  ${errors.length} parse error(s) at: ${errors.map(e => `${e.from}..${e.to}`).join(", ")}`);
  }

  for (const expected of expectedNodes) {
    if (!nodeTypes.has(expected)) {
      problems.push(`  Missing expected node: ${expected}`);
    }
  }

  for (const unexpected of unexpectedNodes) {
    if (nodeTypes.has(unexpected)) {
      problems.push(`  Found unexpected node: ${unexpected}`);
    }
  }

  if (problems.length > 0) {
    failed++;
    console.log(`FAIL: ${label}`);
    for (const p of problems) console.log(p);
    console.log("  Tree:");
    console.log(printTree(tree, source, 4).split("\n").map(l => "    " + l).join("\n"));
    console.log();
    failures.push(label);
  } else {
    passed++;
    console.log(`OK:   ${label}`);
  }
}

// ── Test Specific Constructs ────────────────────────

checkTree("hello world",
  '?[] <- [["Hello", "World"]]',
  ["SourceFile", "BareQuery", "ConstRule", "RuleHead", "EntryMarker", "ConstArrow", "ListLiteral"]
);

checkTree("basic filter with stored relation",
  '?[name, age] := *person{name, age}, age > 18',
  ["SourceFile", "BareQuery", "InlineRule", "RuleHead", "EntryMarker",
   "Assign", "RuleBody", "StoredRelationApplication", "NamedBinding",
   "BinaryExpression", "ComparisonOp"]
);

checkTree("query option :limit",
  '?[x] := *t[x]\n:limit 10',
  ["OptLimit", "QueryOptionLimit", "Integer"]
);

checkTree("query option :sort",
  '?[x, y] := *t[x, y]\n:sort -y, +x',
  ["OptSort", "QueryOptionSort", "SortArg"]
);

checkTree("query option :create",
  '?[a, b] <- [[1, "x"]]\n:create t {a: Int => b: String}',
  ["OptCreate", "QueryOptionCreate", "RelationSpec", "ColSpec", "ColType"]
);

checkTree("query option :put",
  '?[a] <- [[1]]\n:put t {a}',
  ["OptPut", "QueryOptionPut", "RelationSpec"]
);

checkTree("query option :yield",
  '?[a] := *t[a]\n:yield results',
  ["OptYield", "QueryOptionYield"]
);

checkTree("aggregation",
  '?[dept, count(emp)] := *staff{dept, emp}',
  ["AggregationExpr", "AggregationOp", "RuleHead"]
);

checkTree("fixed rule with algorithm",
  '?[node, rank] <~ PageRank(*edges[], theta: 0.85)',
  ["FixedRule", "FixedArrow", "FixedRuleBody", "AlgorithmName", "NamedOption"]
);

checkTree("function call highlighting",
  '?[x, y] := *t[x], y = length(x)',
  ["FunctionCall", "FunctionName", "ArgList"]
);

checkTree("multiple function calls",
  '?[a, b, c] :=\n    *t[a],\n    b = uppercase(a),\n    c = length(a)',
  ["FunctionCall", "FunctionName"]
);

checkTree("system op ::relations",
  '::relations',
  ["SystemOp", "SysRelations", "ColonColon"]
);

checkTree("system op ::columns",
  '::columns person',
  ["SysColumns", "ColonColon"]
);

checkTree("braced query",
  '{\n?[a] <- [[1],[2]]\n:create t {a}\n}',
  ["BracedQuery", "ConstRule", "OptCreate", "QueryOptionCreate"]
);

checkTree("negation",
  '?[x] := *a[x], not *b[x]',
  ["NegatedClause"]
);

checkTree("disjunction",
  '?[x] := *a[x] or *b[x]',
  ["Disjunction"]
);

checkTree("if expression",
  '?[x, y] := *t[x], y = if(x > 0, "pos", "neg")',
  ["SpecialForm", "IfForm"]
);

checkTree("try expression",
  '?[x, y] := *t[x], y = try(x / 0, null)',
  ["SpecialForm", "TryForm", "NullLiteral"]
);

checkTree("string literals",
  '?[x] := x = "hello world"',
  ["DoubleQuotedString"]
);

checkTree("boolean literals",
  '?[x] := x = true or x = false',
  ["BoolLiteral"]
);

checkTree("wildcard",
  '?[x] := *t[x, _]',
  ["Wildcard"]
);

// ── Test All Example Files ──────────────────────────

const files = fs.readdirSync(exampleDir).filter(f => f.endsWith('.cozo'));
for (const file of files) {
  const source = fs.readFileSync(path.join(exampleDir, file), 'utf-8');
  const queries = source.split(/\n\n+/).filter(q => {
    const trimmed = q.trim();
    return trimmed && !trimmed.split('\n').every(l => l.trim().startsWith('#') || l.trim() === '');
  });

  for (const query of queries) {
    totalTests++;
    const tree = configuredParser.parse(query);
    let errors = [];
    const cursor = tree.cursor();
    do {
      if (cursor.type.isError) errors.push(cursor.from);
    } while (cursor.next());

    const firstLine = query.trim().split('\n')[0].slice(0, 60);
    if (errors.length > 0) {
      failed++;
      console.log(`FAIL: ${file} - ${firstLine}`);
      console.log(`  ${errors.length} error(s) at positions: ${errors.join(", ")}`);
      failures.push(`${file}: ${firstLine}`);
    } else {
      passed++;
      console.log(`OK:   ${file} - ${firstLine}`);
    }
  }
}

// ── Summary ─────────────────────────────────────────

console.log(`\n${"=".repeat(60)}`);
console.log(`Total: ${totalTests}, Passed: ${passed}, Failed: ${failed}`);
if (failures.length > 0) {
  console.log(`\nFailures:`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
} else {
  console.log("\nAll tests passed!");
}
