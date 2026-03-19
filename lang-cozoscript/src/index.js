import { parser } from "./parser.js";
import {
  LRLanguage,
  LanguageSupport,
  indentNodeProp,
  foldNodeProp,
  foldInside,
} from "@codemirror/language";
import { syntaxHighlighting } from "@codemirror/language";
import { cozoHighlighting } from "./highlight.js";
import { cozoHighlightStyle, cozoEditorTheme } from "./theme.js";
import { cozoCompletions } from "./complete.js";

export const cozoLanguage = LRLanguage.define({
  parser: parser.configure({
    props: [
      cozoHighlighting,
      indentNodeProp.add({
        BracedQuery: (cx) => cx.baseIndent + cx.unit,
        ListLiteral: (cx) => cx.baseIndent + cx.unit,
        RelationSpec: (cx) => cx.baseIndent + cx.unit,
        FixedRuleBody: (cx) => cx.baseIndent + cx.unit,
        ArgList: (cx) => cx.baseIndent + cx.unit,
      }),
      foldNodeProp.add({
        BracedQuery: foldInside,
        ListLiteral: foldInside,
        RelationSpec: foldInside,
      }),
    ],
  }),
  languageData: {
    commentTokens: { line: "#" },
    closeBrackets: { brackets: ["(", "[", "{", '"', "'"] },
  },
});

export function cozoscript() {
  return new LanguageSupport(cozoLanguage, [
    cozoLanguage.data.of({
      autocomplete: cozoCompletions,
    }),
    syntaxHighlighting(cozoHighlightStyle),
    cozoEditorTheme,
  ]);
}

export { cozoHighlightStyle, cozoEditorTheme, palette } from "./theme.js";
export { cozoCompletions } from "./complete.js";
export { cozoHighlighting } from "./highlight.js";
