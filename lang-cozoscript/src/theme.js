import { HighlightStyle } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

// Catppuccin Mocha palette
const palette = {
  rosewater: "#f5e0dc",
  flamingo: "#f2cdcd",
  pink: "#f5c2e7",
  mauve: "#cba6f7",
  red: "#f38ba8",
  maroon: "#eba0ac",
  peach: "#fab387",
  yellow: "#f9e2af",
  green: "#a6e3a1",
  teal: "#94e2d5",
  sky: "#89dceb",
  sapphire: "#74c7ec",
  blue: "#89b4fa",
  lavender: "#b4befe",
  text: "#cdd6f4",
  subtext1: "#bac2de",
  subtext0: "#a6adc8",
  overlay2: "#9399b2",
  overlay1: "#7f849c",
  overlay0: "#6c7086",
  surface2: "#585b70",
  surface1: "#45475a",
  surface0: "#313244",
  base: "#1e1e2e",
  mantle: "#181825",
  crust: "#11111b",
};

export const cozoEditorTheme = EditorView.theme(
  {
    "&": {
      color: palette.text,
      backgroundColor: palette.base,
    },
    ".cm-content": {
      caretColor: palette.blue,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace",
    },
    ".cm-cursor, .cm-dropCursor": {
      borderLeftColor: palette.blue,
    },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
      {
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
      backgroundColor: palette.surface0 + "40",
    },
    ".cm-tooltip": {
      backgroundColor: palette.surface0,
      color: palette.text,
      border: `1px solid ${palette.surface1}`,
    },
    ".cm-tooltip-autocomplete": {
      "& > ul > li": {
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
        fontSize: "0.9em",
      },
      "& > ul > li[aria-selected]": {
        backgroundColor: palette.blue,
        color: palette.base,
      },
    },
    ".cm-completionLabel": {
      color: palette.text,
    },
    ".cm-completionDetail": {
      color: palette.subtext0,
      fontStyle: "italic",
    },
    ".cm-completionMatchedText": {
      textDecoration: "none",
      color: palette.blue,
      fontWeight: "bold",
    },
    ".cm-panels": {
      backgroundColor: palette.mantle,
      color: palette.text,
    },
    ".cm-searchMatch": {
      backgroundColor: palette.yellow + "40",
    },
    ".cm-searchMatch.cm-searchMatch-selected": {
      backgroundColor: palette.yellow + "80",
    },
    ".cm-foldPlaceholder": {
      backgroundColor: palette.surface0,
      color: palette.subtext0,
      border: "none",
    },
  },
  { dark: true }
);

export const cozoHighlightStyle = HighlightStyle.define([
  // Keywords
  { tag: t.keyword, color: palette.mauve, fontWeight: "bold" },
  { tag: t.controlKeyword, color: palette.mauve, fontWeight: "bold" },

  // Operators
  { tag: t.definitionOperator, color: palette.sky },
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
  {
    tag: t.definition(t.variableName),
    color: palette.blue,
    fontWeight: "bold",
  },
  { tag: t.function(t.variableName), color: palette.sky },
  { tag: t.special(t.variableName), color: palette.red, fontWeight: "bold" },
  {
    tag: t.standard(t.function(t.variableName)),
    color: palette.yellow,
  },
  {
    tag: t.standard(t.className),
    color: palette.yellow,
    fontWeight: "bold",
  },
  { tag: t.variableName, color: palette.text },
  { tag: t.typeName, color: palette.peach },

  // System ops
  { tag: t.special(t.keyword), color: palette.red, fontWeight: "bold" },

  // Comments
  { tag: t.lineComment, color: palette.surface2, fontStyle: "italic" },

  // Errors
  { tag: t.invalid, color: palette.base, backgroundColor: palette.red },

  // Brackets
  { tag: t.paren, color: palette.overlay2 },
  { tag: t.squareBracket, color: palette.overlay2 },
  { tag: t.brace, color: palette.overlay2 },
]);

export { palette };
