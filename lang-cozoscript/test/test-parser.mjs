import { parser } from "../src/parser.js";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const exampleDir = path.join(__dirname, "../../cozo_examples");

let totalTests = 0;
let passed = 0;
let failed = 0;

// Test individual queries from example files
const files = fs.readdirSync(exampleDir).filter(f => f.endsWith('.cozo'));

for (const file of files) {
  const source = fs.readFileSync(path.join(exampleDir, file), 'utf-8');
  // Split by double blank lines (queries are separated by blank lines)
  const queries = source.split(/\n\n+/).filter(q => {
    const trimmed = q.trim();
    return trimmed && !trimmed.split('\n').every(l => l.trim().startsWith('#') || l.trim() === '');
  });

  for (const query of queries) {
    totalTests++;
    const tree = parser.parse(query);

    let errors = [];
    let cursor = tree.cursor();
    do {
      if (cursor.type.isError) {
        errors.push({
          from: cursor.from,
          to: cursor.to,
          context: query.slice(Math.max(0, cursor.from - 10), cursor.to + 10),
        });
      }
    } while (cursor.next());

    const firstLine = query.trim().split('\n')[0].slice(0, 60);
    if (errors.length > 0) {
      failed++;
      console.log(`FAIL: ${file} - ${firstLine}`);
      for (const err of errors.slice(0, 3)) {
        console.log(`  Error at ${err.from}-${err.to}: "...${err.context}..."`);
      }
    } else {
      passed++;
      console.log(`OK:   ${file} - ${firstLine}`);
    }
  }
}

// Additional inline tests
const inlineTests = [
  { name: "hello world", code: '?[] <- [["Hello", "World"]]' },
  { name: "basic filter", code: '?[name, age] := *person{name, age}, age > 18' },
  { name: "system op relations", code: '::relations' },
  { name: "system op columns", code: '::columns person' },
  { name: "query option limit", code: '?[x] := *t[x]\n:limit 10' },
  { name: "aggregation", code: '?[dept, count(emp)] := *staff{dept, emp}' },
  { name: "fixed rule", code: '?[node, rank] <~ PageRank(*edges[])' },
  { name: "braced query", code: '{\n?[a] <- [[1],[2]]\n:create t {a}\n}' },
  { name: "negation", code: '?[x] := *a[x], not *b[x]' },
  { name: "disjunction", code: '?[x] := *a[x] or *b[x]' },
  { name: "unification", code: '?[x, y] := *t[x], y = x + 1' },
  { name: "function call", code: '?[x, y] := *t[x], y = length(x)' },
  { name: "string ops", code: '?[x] := *t[x], starts_with(x, "hello")' },
  { name: "sort option", code: '?[x, y] := *t[x, y]\n:sort -y, +x' },
  { name: "create relation", code: '?[a, b] <- [[1, "x"]]\n:create t {a: Int => b: String}' },
  { name: "if expression", code: '?[x, y] := *t[x], y = if(x > 0, "pos", "neg")' },
  { name: "try expression", code: '?[x, y] := *t[x], y = try(x / 0, null)' },
  { name: "put option", code: '?[a] <- [[1]]\n:put t {a}' },
  { name: "yield option", code: '?[a] := *t[a]\n:yield results' },
  { name: "named binding", code: '?[name] := *person{name, age: a}, a > 18' },
];

for (const test of inlineTests) {
  totalTests++;
  const tree = parser.parse(test.code);

  let hasError = false;
  let cursor = tree.cursor();
  do {
    if (cursor.type.isError) {
      hasError = true;
      break;
    }
  } while (cursor.next());

  if (hasError) {
    failed++;
    console.log(`FAIL: inline - ${test.name}`);
    console.log(`  Code: ${test.code.slice(0, 80)}`);
  } else {
    passed++;
    console.log(`OK:   inline - ${test.name}`);
  }
}

console.log(`\n${'='.repeat(50)}`);
console.log(`Total: ${totalTests}, Passed: ${passed}, Failed: ${failed}`);
if (failed > 0) {
  process.exit(1);
}
