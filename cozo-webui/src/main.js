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
import { EXAMPLES } from "./examples.js";
import "./style.css";

// ── State ────────────────────────────────────────────
let selectedExample = 0;
let showExamples = true;
let editorView = null;

// ── Build DOM ────────────────────────────────────────
const app = document.getElementById("app");

// Toolbar
const toolbar = document.createElement("div");
toolbar.className = "toolbar";
toolbar.innerHTML = `
  <div class="toolbar-title">CozoScript Editor <span>CodeMirror 6 + Lezer</span></div>
  <button class="btn btn-primary" id="btn-run">Parse <kbd>Ctrl+Enter</kbd></button>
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
editorHeader.innerHTML = `<strong>Editor</strong> <span>Tab: autocomplete &middot; Ctrl+Enter: parse &middot; Ctrl+/: comment</span>`;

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

Type a CozoScript query above, then press <kbd>Ctrl+Enter</kbd> to parse.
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

// ── Parse Query ──────────────────────────────────────

function setOutput(html) {
  outputBody.innerHTML = html;
}

function parseQuery() {
  const code = editorView.state.doc.toString();
  if (!code.trim()) {
    setOutput('<span class="error">No query to parse.</span>');
    return;
  }

  // Use the Lezer parser from the language extension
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
  output += `Parse tree root: ${tree.topNode.type.name}\n`;

  let nodeCount = 0;
  cursor = tree.cursor();
  do { nodeCount++; } while (cursor.next());
  output += `Node count: ${nodeCount}\n\n`;

  output += `<span class="info">Detected constructs:</span>\n`;

  if (nodeTypes.has("InlineRule"))
    output += `<span class="bullet">  * </span>Inline rules (:=)\n`;
  if (nodeTypes.has("FixedRule"))
    output += `<span class="bullet">  * </span>Fixed rules (<~)\n`;
  if (nodeTypes.has("ConstRule"))
    output += `<span class="bullet">  * </span>Constant rules (<-)\n`;
  if (nodeTypes.has("AggregationExpr"))
    output += `<span class="bullet">  * </span>Aggregations\n`;
  if (nodeTypes.has("StoredRelationApplication"))
    output += `<span class="bullet">  * </span>Stored relation access (*rel)\n`;
  if (nodeTypes.has("FunctionCall"))
    output += `<span class="bullet">  * </span>Function calls\n`;
  if ([...nodeTypes].some((t) => t.startsWith("Sys")))
    output += `<span class="bullet">  * </span>System operations (::)\n`;
  if ([...nodeTypes].some((t) => t.startsWith("Opt")))
    output += `<span class="bullet">  * </span>Query options\n`;
  if (nodeTypes.has("BracedQuery"))
    output += `<span class="bullet">  * </span>Braced query blocks\n`;
  if (nodeTypes.has("NegatedClause"))
    output += `<span class="bullet">  * </span>Negation\n`;
  if (nodeTypes.has("Disjunction") && nodeTypes.has("or"))
    output += `<span class="bullet">  * </span>Disjunction (or)\n`;

  setOutput(output);
}

// ── Editor Setup ─────────────────────────────────────

const runKeymap = keymap.of([
  {
    key: "Ctrl-Enter",
    run: () => {
      parseQuery();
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

document.getElementById("btn-run").addEventListener("click", parseQuery);

document.getElementById("btn-examples").addEventListener("click", () => {
  showExamples = !showExamples;
  examplePanel.classList.toggle("hidden", !showExamples);
  document.getElementById("btn-examples").classList.toggle("btn-active", showExamples);
});

// Render initial examples
renderExamples();

// Focus editor
editorView.focus();
