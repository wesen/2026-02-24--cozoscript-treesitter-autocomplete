#!/usr/bin/env node
/**
 * Inspect specific nodes in the Lezer parse tree.
 * Shows node type name, id, anonymous/named status, and all properties.
 * Useful for debugging why styleTags doesn't match a particular node.
 *
 * Usage:
 *   node test/inspect-node.mjs '?[count(x)] := *t[x]'
 *   node test/inspect-node.mjs '?[count(x)] := *t[x]' --filter AggregationOp,count
 *   node test/inspect-node.mjs '::relations' --filter ColonColon
 */

import { parser } from "../src/parser.js";
import { cozoHighlighting } from "../src/highlight.js";

const args = process.argv.slice(2);
const filterIdx = args.indexOf("--filter");
let code = args[0] || '?[count(x)] := *t[x]';
let filter = null;

if (filterIdx >= 0) {
  filter = new Set(args[filterIdx + 1].split(","));
  if (filterIdx === 0) code = args[2] || code;
}

const configuredParser = parser.configure({ props: [cozoHighlighting] });
const tree = configuredParser.parse(code);

console.log(`Code: ${code}`);
console.log(`Filter: ${filter ? [...filter].join(", ") : "(none — showing all)"}`);
console.log();

const cursor = tree.cursor();
do {
  const name = cursor.type.name;
  if (filter && !filter.has(name)) continue;

  const from = cursor.from;
  const to = cursor.to;
  const text = code.slice(from, to);
  const t = cursor.type;

  console.log(`${name} [${from}..${to}] "${text}"`);
  console.log(`  id=${t.id}  named=${!t.isAnonymous}  skipped=${t.isSkipped}  error=${t.isError}`);

  // Show props (where styleTags stores highlight info)
  const propsObj = t.props;
  if (propsObj && Object.keys(propsObj).length > 0) {
    console.log(`  props:`, propsObj);
  } else {
    console.log(`  props: (empty — no styleTags match)`);
  }

  // Check if it has children
  const hasKids = cursor.firstChild();
  if (hasKids) {
    console.log(`  children: yes (first child: ${cursor.type.name})`);
    cursor.parent();
  } else {
    console.log(`  children: none (leaf node)`);
  }
  console.log();
} while (cursor.next());
