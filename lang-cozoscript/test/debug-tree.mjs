import { parser } from "../src/parser.js";

const code = `?[id, tags, tag_count, first_tag] :=
    *article{id, tags},
    is_list(tags),
    tag_count = length(tags),
    first_tag = first(tags)
:sort -tag_count`;

const tree = parser.parse(code);

function printTree(cursor, source, indent = 0) {
  do {
    const from = cursor.from;
    const to = cursor.to;
    const text = source.slice(from, to);
    const snippet = text.length > 40 ? text.slice(0, 40) + "..." : text;
    const pad = "  ".repeat(indent);
    console.log(`${pad}${cursor.type.name} [${from}-${to}] ${cursor.type.isError ? "ERROR" : ""} "${snippet.replace(/\n/g, "\\n")}"`);
    if (cursor.firstChild()) {
      printTree(cursor, source, indent + 1);
      cursor.parent();
    }
  } while (cursor.nextSibling());
}

let cursor = tree.cursor();
cursor.firstChild();
printTree(cursor, code);
