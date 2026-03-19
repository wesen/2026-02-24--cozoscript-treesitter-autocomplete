import { EditorState } from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  rectangularSelection,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import {
  closeBrackets,
  closeBracketsKeymap,
  autocompletion,
  completionKeymap,
} from "@codemirror/autocomplete";
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
} from "@codemirror/language";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { cozoscript } from "lang-cozoscript";
import init, { CozoDb } from "cozo-lib-wasm";
import { EXAMPLES } from "./examples.js";
import "./style.css";

// ── State ────────────────────────────────────────────
let selectedExample = 0;
let showExamples = true;
let editorView = null;
let db = null;
let dbReady = false;

// ── Build DOM ────────────────────────────────────────
const app = document.getElementById("app");

// Toolbar
const toolbar = document.createElement("div");
toolbar.className = "toolbar";
toolbar.innerHTML = `
  <div class="toolbar-title">CozoScript Editor <span>CodeMirror 6 + Lezer</span></div>
  <span id="db-status" class="db-status">Loading WASM...</span>
  <button class="btn btn-primary" id="btn-run">Run <kbd>Ctrl+Enter</kbd></button>
  <button class="btn" id="btn-parse">Parse Only</button>
  <button class="btn" id="btn-tree">Parse Tree</button>
  <button class="btn btn-active" id="btn-examples">Examples</button>
`;
app.appendChild(toolbar);

// Main content
const mainContent = document.createElement("div");
mainContent.className = "main-content";

// Editor panel
const editorPanel = document.createElement("div");
editorPanel.className = "editor-panel";

const editorHeader = document.createElement("div");
editorHeader.className = "editor-header";
editorHeader.innerHTML = `<strong>Editor</strong> <span>Tab: autocomplete &middot; Ctrl+Enter: run query &middot; Ctrl+/: comment</span>`;

const editorContainer = document.createElement("div");
editorContainer.className = "editor-container";

editorPanel.appendChild(editorHeader);
editorPanel.appendChild(editorContainer);

// Output panel
const outputPanel = document.createElement("div");
outputPanel.className = "output-panel";

const outputHeader = document.createElement("div");
outputHeader.className = "output-header";
outputHeader.innerHTML = `<strong>Output</strong>`;

const outputBody = document.createElement("div");
outputBody.className = "output-body";
outputBody.innerHTML = `<span class="info">Welcome to the CozoScript Editor!</span>

Initializing CozoDB WASM database...
Type a CozoScript query above, then press <kbd>Ctrl+Enter</kbd> to run.
Press <kbd>Tab</kbd> for context-aware autocomplete.
Browse examples in the sidebar to get started.`;

outputPanel.appendChild(outputHeader);
outputPanel.appendChild(outputBody);

editorPanel.appendChild(outputPanel);
mainContent.appendChild(editorPanel);

// Example panel
const examplePanel = document.createElement("div");
examplePanel.className = "example-panel";

const exampleHeader = document.createElement("div");
exampleHeader.className = "example-header";
exampleHeader.textContent = "Examples";

const exampleList = document.createElement("div");
exampleList.className = "example-list";

function renderExamples() {
  exampleList.innerHTML = "";
  EXAMPLES.forEach((ex, i) => {
    const item = document.createElement("div");
    item.className = "example-item" + (i === selectedExample ? " selected" : "");
    item.innerHTML = `<span class="name">${ex.name}</span><span class="desc">${ex.desc}</span>`;
    item.addEventListener("click", () => loadExample(i));
    exampleList.appendChild(item);
  });
}

function loadExample(index) {
  selectedExample = index;
  const ex = EXAMPLES[index];
  editorView.dispatch({
    changes: { from: 0, to: editorView.state.doc.length, insert: ex.code },
  });
  renderExamples();
  setOutput(
    `<span class="info">Loaded: ${ex.name}</span>\n${ex.desc}`
  );
  editorView.focus();
}

examplePanel.appendChild(exampleHeader);
examplePanel.appendChild(exampleList);
mainContent.appendChild(examplePanel);
app.appendChild(mainContent);

// Status bar
const statusBar = document.createElement("div");
statusBar.className = "status-bar";
statusBar.innerHTML = `
  <span class="mode">EDITOR</span>
  <span><kbd>Tab</kbd> complete</span>
  <span><kbd>Ctrl+Enter</kbd> parse</span>
  <span><kbd>Ctrl+/</kbd> comment</span>
`;
app.appendChild(statusBar);

// ── CozoDB WASM Initialization ───────────────────────

async function initCozoDB() {
  const statusEl = document.getElementById("db-status");
  try {
    await init();
    db = CozoDb.new();
    dbReady = true;
    statusEl.textContent = "DB Ready";
    statusEl.classList.add("db-ready");
    setOutput(`<span class="success">CozoDB WASM initialized successfully!</span>

Type a CozoScript query above, then press <kbd>Ctrl+Enter</kbd> to run.
Press <kbd>Tab</kbd> for context-aware autocomplete.
Browse examples in the sidebar to get started.`);
  } catch (e) {
    statusEl.textContent = "DB Error";
    statusEl.classList.add("db-error");
    setOutput(`<span class="error">Failed to initialize CozoDB WASM: ${e.message}</span>\n\nYou can still use "Parse Only" to check syntax.`);
  }
}

// ── Output ───────────────────────────────────────────

function setOutput(html) {
  outputBody.innerHTML = html;
}

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// ── Parse Query (syntax check only) ──────────────────

function parseQuery() {
  const code = editorView.state.doc.toString();
  if (!code.trim()) {
    setOutput('<span class="error">No query to parse.</span>');
    return;
  }

  const tree = editorView.state.tree;

  let errors = [];
  let nodeTypes = new Set();
  let cursor = tree.cursor();
  do {
    nodeTypes.add(cursor.type.name);
    if (cursor.type.isError) {
      const line = editorView.state.doc.lineAt(cursor.from);
      errors.push({
        from: cursor.from,
        to: cursor.to,
        line: line.number,
        col: cursor.from - line.from + 1,
      });
    }
  } while (cursor.next());

  if (errors.length > 0) {
    let errorHtml = `<span class="error">Parse errors found:</span>\n\n`;
    for (const err of errors.slice(0, 10)) {
      errorHtml += `<span class="error">  Line ${err.line}, Col ${err.col}: syntax error</span>\n`;
    }
    if (errors.length > 10) {
      errorHtml += `<span class="error">  ... and ${errors.length - 10} more errors</span>\n`;
    }
    setOutput(errorHtml);
    return;
  }

  let output = `<span class="success">Query parsed successfully!</span>\n\n`;

  let nodeCount = 0;
  cursor = tree.cursor();
  do { nodeCount++; } while (cursor.next());
  output += `Node count: ${nodeCount}\n\n`;

  output += `<span class="info">Detected constructs:</span>\n`;

  const constructs = [
    ["InlineRule", "Inline rules (:=)"],
    ["FixedRule", "Fixed rules (<~)"],
    ["ConstRule", "Constant rules (<-)"],
    ["AggregationExpr", "Aggregations"],
    ["StoredRelationApplication", "Stored relation access (*rel)"],
    ["FunctionCall", "Function calls"],
    ["BracedQuery", "Braced query blocks"],
    ["NegatedClause", "Negation"],
  ];

  for (const [type, label] of constructs) {
    if (nodeTypes.has(type))
      output += `<span class="bullet">  * </span>${label}\n`;
  }
  if ([...nodeTypes].some((t) => t.startsWith("Sys")))
    output += `<span class="bullet">  * </span>System operations (::)\n`;
  if ([...nodeTypes].some((t) => t.startsWith("Opt")))
    output += `<span class="bullet">  * </span>Query options\n`;

  setOutput(output);
}

// ── Run Query (execute via CozoDB WASM) ──────────────

function formatResultTable(headers, rows) {
  if (rows.length === 0) {
    return `<span class="info">(no rows returned)</span>`;
  }

  // Calculate column widths
  const widths = headers.map((h, i) => {
    const maxDataWidth = rows.reduce((max, row) => {
      const val = String(row[i] ?? "null");
      return Math.max(max, val.length);
    }, 0);
    return Math.max(h.length, Math.min(maxDataWidth, 40));
  });

  // Header
  let table = `<span class="info">${headers.map((h, i) => h.padEnd(widths[i])).join(" | ")}</span>\n`;
  table += `<span class="info">${widths.map((w) => "-".repeat(w)).join("-+-")}</span>\n`;

  // Rows
  for (const row of rows) {
    const cells = row.map((val, i) => {
      let s = val === null ? "null" : typeof val === "object" ? JSON.stringify(val) : String(val);
      if (s.length > 40) s = s.slice(0, 37) + "...";
      return s.padEnd(widths[i]);
    });
    table += cells.join(" | ") + "\n";
  }

  table += `\n<span class="info">(${rows.length} row${rows.length === 1 ? "" : "s"})</span>`;
  return table;
}

function runQuery() {
  const code = editorView.state.doc.toString();
  if (!code.trim()) {
    setOutput('<span class="error">No query to run.</span>');
    return;
  }

  if (!dbReady) {
    setOutput('<span class="error">CozoDB WASM not initialized. Use "Parse Only" instead.</span>');
    return;
  }

  const start = performance.now();
  let resultStr;
  try {
    resultStr = db.run(code, "{}", false);
  } catch (e) {
    setOutput(`<span class="error">Runtime error: ${escapeHtml(String(e))}</span>`);
    return;
  }
  const elapsed = (performance.now() - start).toFixed(1);

  let result;
  try {
    result = JSON.parse(resultStr);
  } catch {
    setOutput(`<span class="error">Failed to parse result: ${escapeHtml(resultStr)}</span>`);
    return;
  }

  if (result.ok === false) {
    let msg = result.display || result.message || JSON.stringify(result);
    setOutput(`<span class="error">Query error:</span>\n\n${escapeHtml(msg)}`);
    return;
  }

  const headers = result.headers || [];
  const rows = result.rows || [];

  let output = `<span class="success">Query executed successfully</span> <span class="info">(${elapsed}ms)</span>\n\n`;
  output += formatResultTable(headers, rows);

  setOutput(output);
}

// ── Parse Tree Debug View ────────────────────────────

function showParseTree() {
  const code = editorView.state.doc.toString();
  if (!code.trim()) {
    setOutput('<span class="error">No code to parse.</span>');
    return;
  }

  const tree = editorView.state.tree;
  let lines = [];

  function walk(cursor, depth) {
    do {
      const from = cursor.from;
      const to = cursor.to;
      const name = cursor.type.name;
      const isError = cursor.type.isError;
      const indent = "  ".repeat(depth);
      const nameClass = isError ? "error" : name[0] === name[0].toUpperCase() ? "success" : "";
      const posStr = `${from}..${to}`;
      const hasChildren = cursor.firstChild();

      if (hasChildren) {
        lines.push(
          `${indent}<span class="${nameClass}">${escapeHtml(name)}</span>` +
          ` <span class="tree-pos">[${posStr}]</span>`
        );
        walk(cursor, depth + 1);
        cursor.parent();
      } else {
        const text = code.slice(from, to);
        const snippet = text.length > 50
          ? text.slice(0, 47).replace(/\n/g, "\\n") + "..."
          : text.replace(/\n/g, "\\n");
        lines.push(
          `${indent}<span class="${nameClass}">${escapeHtml(name)}</span>` +
          ` <span class="tree-pos">[${posStr}]</span>` +
          ` <span class="tree-text">${escapeHtml(snippet)}</span>`
        );
      }
    } while (cursor.nextSibling());
  }

  const cursor = tree.cursor();
  lines.push(`<span class="info">${escapeHtml(cursor.type.name)}</span> <span class="tree-pos">[0..${code.length}]</span>`);
  if (cursor.firstChild()) {
    walk(cursor, 1);
  }

  setOutput(lines.join("\n"));
}

// ── Editor Setup ─────────────────────────────────────

const runKeymap = keymap.of([
  {
    key: "Ctrl-Enter",
    run: () => {
      runQuery();
      return true;
    },
  },
]);

const state = EditorState.create({
  doc: EXAMPLES[0].code,
  extensions: [
    lineNumbers(),
    highlightActiveLine(),
    highlightActiveLineGutter(),
    drawSelection(),
    rectangularSelection(),
    history(),
    bracketMatching(),
    closeBrackets(),
    foldGutter(),
    highlightSelectionMatches(),
    autocompletion({
      activateOnTyping: false,
      maxRenderedOptions: 15,
    }),
    keymap.of([
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...historyKeymap,
      ...completionKeymap,
      ...foldKeymap,
      ...searchKeymap,
    ]),
    runKeymap,
    cozoscript(),
    EditorView.lineWrapping,
  ],
});

editorView = new EditorView({
  state,
  parent: editorContainer,
});

// ── Event Handlers ───────────────────────────────────

document.getElementById("btn-run").addEventListener("click", runQuery);
document.getElementById("btn-parse").addEventListener("click", parseQuery);
document.getElementById("btn-tree").addEventListener("click", showParseTree);

document.getElementById("btn-examples").addEventListener("click", () => {
  showExamples = !showExamples;
  examplePanel.classList.toggle("hidden", !showExamples);
  document.getElementById("btn-examples").classList.toggle("btn-active", showExamples);
});

// Render initial examples
renderExamples();

// Focus editor
editorView.focus();

// Initialize CozoDB WASM
initCozoDB();
