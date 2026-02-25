#!/usr/bin/env python3.11
"""
CozoScript TUI - A terminal user interface for CozoScript with:
  - Tree-sitter powered syntax highlighting
  - Context-aware tab-complete autocomplete
  - Multi-line editing
  - Query history
  - Example browser
"""

import ctypes
import os
import sys
import re
from typing import List, Iterable

from prompt_toolkit import PromptSession
from prompt_toolkit.application import Application
from prompt_toolkit.buffer import Buffer
from prompt_toolkit.completion import Completer, Completion, CompleteEvent
from prompt_toolkit.document import Document
from prompt_toolkit.filters import has_focus
from prompt_toolkit.formatted_text import HTML, FormattedText, StyleAndTextTuples
from prompt_toolkit.history import FileHistory
from prompt_toolkit.key_binding import KeyBindings
from prompt_toolkit.layout import Layout
from prompt_toolkit.layout.containers import (
    HSplit, VSplit, Window, FloatContainer, Float, ConditionalContainer
)
from prompt_toolkit.layout.controls import BufferControl, FormattedTextControl
from prompt_toolkit.layout.dimension import D
from prompt_toolkit.layout.menus import CompletionsMenu
from prompt_toolkit.lexers import Lexer
from prompt_toolkit.styles import Style
from prompt_toolkit.widgets import TextArea, Frame, Box, Label
from prompt_toolkit.filters import Condition

from tree_sitter import Language, Parser

# ============================================================
# Load the tree-sitter CozoScript grammar
# ============================================================
_LIB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                          '../tree-sitter-cozoscript/cozoscript.so')
_lib = ctypes.CDLL(_LIB_PATH)
_lib.tree_sitter_cozoscript.restype = ctypes.c_void_p
COZOSCRIPT_LANG = Language(_lib.tree_sitter_cozoscript())
_parser = Parser(COZOSCRIPT_LANG)


# ============================================================
# Syntax Highlighting via Tree-sitter
# ============================================================

# Mapping from tree-sitter node types to prompt_toolkit style classes
NODE_STYLE_MAP = {
    # Keywords
    'not': 'class:keyword',
    'or': 'class:keyword',
    'and': 'class:keyword',
    'in': 'class:keyword',
    ':=': 'class:operator',
    '<~': 'class:operator',
    '<-': 'class:operator',
    '=>': 'class:operator',
    '?': 'class:entry_rule',
    # Literals
    'null_literal': 'class:literal.null',
    'bool_literal': 'class:literal.bool',
    'integer_literal': 'class:literal.number',
    'float_literal': 'class:literal.number',
    'double_quoted_string': 'class:literal.string',
    'single_quoted_string': 'class:literal.string',
    'raw_string': 'class:literal.string',
    'escape_sequence': 'class:literal.string.escape',
    # Rule components
    'rule_name': 'class:rule.name',
    'aggregation_op': 'class:aggregation',
    'aggregation_expr': 'class:aggregation',
    'algorithm_name': 'class:algorithm',
    'function_name': 'class:function',
    # Query options
    'opt_limit': 'class:query_option',
    'opt_offset': 'class:query_option',
    'opt_timeout': 'class:query_option',
    'opt_sleep': 'class:query_option',
    'opt_sort': 'class:query_option',
    'opt_assert': 'class:query_option',
    'opt_create': 'class:query_option',
    'opt_put': 'class:query_option',
    'opt_rm': 'class:query_option',
    'opt_ensure': 'class:query_option',
    'opt_ensure_not': 'class:query_option',
    'opt_replace': 'class:query_option',
    'opt_yield': 'class:query_option',
    ':limit': 'class:query_option.keyword',
    ':offset': 'class:query_option.keyword',
    ':timeout': 'class:query_option.keyword',
    ':sleep': 'class:query_option.keyword',
    ':sort': 'class:query_option.keyword',
    ':order': 'class:query_option.keyword',
    ':assert': 'class:query_option.keyword',
    ':create': 'class:query_option.keyword',
    ':put': 'class:query_option.keyword',
    ':rm': 'class:query_option.keyword',
    ':ensure': 'class:query_option.keyword',
    ':ensure_not': 'class:query_option.keyword',
    ':replace': 'class:query_option.keyword',
    ':yield': 'class:query_option.keyword',
    # System ops
    'sys_relations': 'class:system_op',
    'sys_columns': 'class:system_op',
    'sys_remove': 'class:system_op',
    'sys_rename': 'class:system_op',
    'sys_show_triggers': 'class:system_op',
    'sys_set_triggers': 'class:system_op',
    'sys_access_level': 'class:system_op',
    'sys_running': 'class:system_op',
    'sys_kill': 'class:system_op',
    'sys_compact': 'class:system_op',
    'sys_explain': 'class:system_op',
    '::': 'class:system_op.prefix',
    # Stored relation
    '*': 'class:stored_relation.star',
    'relation_name': 'class:stored_relation.name',
    # Types
    'col_type': 'class:type',
    # Comments
    'comment': 'class:comment',
    # Operators
    '==': 'class:operator',
    '!=': 'class:operator',
    '>=': 'class:operator',
    '<=': 'class:operator',
    '>': 'class:operator',
    '<': 'class:operator',
    '+': 'class:operator',
    '-': 'class:operator',
    '*': 'class:operator',
    '/': 'class:operator',
    '%': 'class:operator',
    '^': 'class:operator',
    '~': 'class:operator',
    '++': 'class:operator',
    '&&': 'class:operator',
    '||': 'class:operator',
    '!': 'class:operator',
    # Errors
    'ERROR': 'class:error',
}


def get_token_style(node_type: str) -> str:
    """Get the style for a given node type."""
    return NODE_STYLE_MAP.get(node_type, '')


def collect_tokens(node, source: bytes, tokens: list):
    """Recursively collect leaf tokens with their styles."""
    if len(node.children) == 0:
        # Leaf node
        style = get_token_style(node.type)
        if not style:
            # Check parent for context
            pass
        text = source[node.start_byte:node.end_byte].decode('utf-8', errors='replace')
        tokens.append((node.start_byte, node.end_byte, style, text))
    else:
        # Check if this non-leaf node has a style (for parent-level styling)
        parent_style = get_token_style(node.type)
        for child in node.children:
            collect_tokens(child, source, tokens)


class CozoScriptLexer(Lexer):
    """Tree-sitter powered lexer for CozoScript."""

    def lex_document(self, document: Document):
        """Return a callable that returns formatted text for a given line."""
        text = document.text
        source = text.encode('utf-8')
        tree = _parser.parse(source)

        # Collect all tokens
        all_tokens = []
        collect_tokens(tree.root_node, source, all_tokens)

        # Build line-by-line token map
        lines = text.split('\n')
        line_starts = []
        pos = 0
        for line in lines:
            line_starts.append(pos)
            pos += len(line) + 1  # +1 for newline

        def get_line(lineno: int) -> StyleAndTextTuples:
            if lineno >= len(lines):
                return []

            line_start = line_starts[lineno]
            line_end = line_start + len(lines[lineno])

            result = []
            last_pos = line_start

            # Filter tokens for this line
            line_tokens = [
                (s, e, style, txt)
                for s, e, style, txt in all_tokens
                if s < line_end and e > line_start
            ]

            for tok_start, tok_end, style, tok_text in sorted(line_tokens, key=lambda x: x[0]):
                # Clip to line boundaries
                clipped_start = max(tok_start, line_start)
                clipped_end = min(tok_end, line_end)

                if clipped_start > last_pos:
                    # Gap - unstyled text
                    gap = text[last_pos:clipped_start]
                    if gap:
                        result.append(('', gap))

                # Get the actual text for this token on this line
                tok_line_text = text[clipped_start:clipped_end]
                if tok_line_text:
                    result.append((style, tok_line_text))

                last_pos = clipped_end

            # Remaining text on line
            if last_pos < line_end:
                result.append(('', text[last_pos:line_end]))

            return result

        return get_line


# ============================================================
# Autocomplete
# ============================================================

# All keywords and built-ins for completion
KEYWORDS = [
    'not', 'or', 'and', 'in', 'null', 'true', 'false',
    'default', 'on', 'put', 'rm', 'replace',
    'normal', 'protected', 'read_only', 'hidden',
    'none', 'some',
]

QUERY_OPTIONS = [
    ':limit', ':offset', ':timeout', ':sleep', ':sort', ':order',
    ':assert', ':create', ':put', ':rm', ':ensure', ':ensure_not',
    ':replace', ':yield',
]

SYSTEM_OPS = [
    '::relations', '::columns', '::remove', '::rename',
    '::show_triggers', '::set_triggers', '::access_level',
    '::running', '::kill', '::compact', '::explain',
]

AGGREGATION_OPS = [
    'min', 'max', 'union', 'intersection', 'choice', 'min_cost',
    'shortest', 'bit_and', 'bit_or', 'count', 'count_unique',
    'collect', 'unique', 'group_count', 'bit_xor', 'latest_by',
    'smallest_by', 'choice_rand', 'mean', 'sum', 'product',
    'variance', 'std_dev',
]

FUNCTIONS = [
    # Equality/comparison
    'eq', 'neq', 'gt', 'ge', 'lt', 'le',
    # Boolean
    'negate', 'assert',
    # Math
    'add', 'sub', 'mul', 'div', 'minus', 'pow', 'mod',
    'abs', 'signum', 'floor', 'ceil', 'round', 'exp', 'exp2',
    'ln', 'log2', 'log10', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2',
    'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
    'sqrt', 'cbrt', 'hypot', 'haversine', 'haversine_deg_input',
    'deg_to_rad', 'rad_to_deg',
    # String
    'length', 'concat', 'str_includes', 'lowercase', 'uppercase',
    'trim', 'trim_start', 'trim_end', 'starts_with', 'ends_with',
    'unicode_normalize', 'chars', 'from_substrings',
    'split', 'slice', 'str_replace',
    # List
    'list', 'get', 'first', 'last', 'append', 'prepend',
    'reverse', 'zip', 'flatten', 'compact', 'take', 'drop',
    'chunks', 'chunks_exact', 'windows', 'difference',
    'sorted', 'sort_by',
    # Binary
    'bit_not', 'bit_shift_left', 'bit_shift_right',
    'encode_base64', 'decode_base64',
    # Type checking
    'to_int', 'to_float', 'to_string', 'to_bool', 'to_uuid',
    'is_null', 'is_int', 'is_float', 'is_finite', 'is_infinite', 'is_nan',
    'is_num', 'is_bytes', 'is_list', 'is_string', 'is_uuid',
    'coalesce', 'null_if',
    # Random
    'rand_float', 'rand_bernoulli', 'rand_int', 'rand_choose',
    'rand_uuid_v1', 'rand_uuid_v4',
    # Regex
    'regex_matches', 'regex_replace', 'regex_replace_all',
    'regex_extract', 'regex_extract_first',
    # Timestamp
    'now', 'format_timestamp', 'parse_timestamp',
    # Special forms
    'try', 'if', 'cond',
]

ALGORITHMS = [
    'Constant', 'ReorderSort', 'CsvReader',
    'ConnectedComponents', 'StronglyConnectedComponents', 'SCC',
    'ShortestPathDijkstra', 'ShortestPathAStar', 'KShortestPathYen',
    'BreadthFirstSearch', 'BFS', 'DepthFirstSearch', 'DFS',
    'ClusteringCoefficients', 'CommunityDetectionLouvain', 'LabelPropagation',
    'DegreeCentrality', 'PageRank', 'ClosenessCentrality', 'BetweennessCentrality',
    'RandomWalk',
]

COL_TYPES = ['Int', 'Float', 'String', 'Bool', 'Bytes', 'Uuid', 'List', 'Validity']

# Completion metadata for display
COMPLETION_META = {
    # Query options
    ':limit': 'Limit output to N rows',
    ':offset': 'Skip first N rows',
    ':timeout': 'Abort after N seconds',
    ':sleep': 'Wait N seconds after completion',
    ':sort': 'Sort output by columns',
    ':order': 'Alias for :sort',
    ':assert': 'Assert none/some rows exist',
    ':create': 'Create a stored relation',
    ':put': 'Insert/upsert rows',
    ':rm': 'Remove rows',
    ':ensure': 'Ensure rows exist',
    ':ensure_not': 'Ensure rows do not exist',
    ':replace': 'Replace all rows',
    ':yield': 'Yield result for chaining',
    # System ops
    '::relations': 'List all stored relations',
    '::columns': 'List columns of a relation',
    '::remove': 'Remove stored relations',
    '::rename': 'Rename a stored relation',
    '::show_triggers': 'Show triggers for a relation',
    '::set_triggers': 'Set triggers for a relation',
    '::access_level': 'Set access level',
    '::running': 'Show running queries',
    '::kill': 'Kill a running query',
    '::compact': 'Run compaction',
    '::explain': 'Explain query plan',
    # Aggregations
    'min': 'Aggregate minimum value (semi-lattice)',
    'max': 'Aggregate maximum value (semi-lattice)',
    'count': 'Count values',
    'count_unique': 'Count unique values',
    'collect': 'Collect values into list',
    'unique': 'Collect unique values into list',
    'sum': 'Sum of values',
    'mean': 'Mean of values',
    'product': 'Product of values',
    'variance': 'Sample variance',
    'std_dev': 'Sample standard deviation',
    'group_count': 'Count occurrences of each value',
    'union': 'Union of lists (semi-lattice)',
    'intersection': 'Intersection of lists (semi-lattice)',
    'choice': 'Choose a non-null value (semi-lattice)',
    'choice_rand': 'Randomly choose a value',
    'min_cost': 'Choose list with minimum cost (semi-lattice)',
    'shortest': 'Shortest list (semi-lattice)',
    'latest_by': 'Value with maximum timestamp',
    'smallest_by': 'Value with minimum cost',
    'bit_and': 'Bitwise AND (semi-lattice)',
    'bit_or': 'Bitwise OR (semi-lattice)',
    'bit_xor': 'Bitwise XOR',
    # Functions
    'abs': 'Absolute value',
    'floor': 'Floor of a number',
    'ceil': 'Ceiling of a number',
    'round': 'Round to nearest integer',
    'sqrt': 'Square root',
    'pow': 'Power: x^y',
    'mod': 'Modulo: x%y',
    'exp': 'Natural exponential e^x',
    'ln': 'Natural logarithm',
    'log2': 'Base-2 logarithm',
    'log10': 'Base-10 logarithm',
    'sin': 'Sine', 'cos': 'Cosine', 'tan': 'Tangent',
    'concat': 'Concatenate strings or lists',
    'length': 'Length of string or list',
    'lowercase': 'Convert to lowercase',
    'uppercase': 'Convert to uppercase',
    'trim': 'Trim whitespace',
    'starts_with': 'Check string prefix',
    'ends_with': 'Check string suffix',
    'split': 'Split string',
    'get': 'Get element from list by index',
    'first': 'First element of list',
    'last': 'Last element of list',
    'append': 'Append to list',
    'prepend': 'Prepend to list',
    'reverse': 'Reverse a list',
    'flatten': 'Flatten nested list',
    'sorted': 'Sort a list',
    'is_null': 'Check if value is null',
    'is_int': 'Check if value is integer',
    'is_float': 'Check if value is float',
    'is_string': 'Check if value is string',
    'is_list': 'Check if value is list',
    'is_uuid': 'Check if value is UUID',
    'coalesce': 'Return first non-null value (operator: ~)',
    'to_int': 'Convert to integer',
    'to_float': 'Convert to float',
    'to_string': 'Convert to string',
    'now': 'Current timestamp (seconds since epoch)',
    'format_timestamp': 'Format timestamp as RFC3339 string',
    'parse_timestamp': 'Parse RFC3339 string to timestamp',
    'rand_float': 'Random float in [0,1]',
    'rand_int': 'Random integer in range',
    'rand_uuid_v4': 'Generate random UUID v4',
    'rand_uuid_v1': 'Generate UUID v1 (timestamp-based)',
    'regex_matches': 'Test regex match',
    'regex_replace': 'Replace first regex match',
    'regex_replace_all': 'Replace all regex matches',
    'regex_extract': 'Extract all regex matches',
    'try': 'Try expressions, return first non-error',
    'if': 'Conditional: if(cond, then, else)',
    'cond': 'Multi-branch conditional',
    # Algorithms
    'PageRank': 'PageRank centrality algorithm',
    'BFS': 'Breadth-first search',
    'DFS': 'Depth-first search',
    'BreadthFirstSearch': 'Breadth-first search',
    'DepthFirstSearch': 'Depth-first search',
    'ShortestPathDijkstra': "Dijkstra's shortest path",
    'ShortestPathAStar': 'A* shortest path',
    'KShortestPathYen': "Yen's K shortest paths",
    'ConnectedComponents': 'Find connected components',
    'StronglyConnectedComponents': 'Find strongly connected components',
    'DegreeCentrality': 'Compute degree centrality',
    'ClosenessCentrality': 'Compute closeness centrality',
    'BetweennessCentrality': 'Compute betweenness centrality',
    'CommunityDetectionLouvain': 'Louvain community detection',
    'LabelPropagation': 'Label propagation community detection',
    'ClusteringCoefficients': 'Compute clustering coefficients',
    'RandomWalk': 'Perform random walk on graph',
    'Constant': 'Return constant data',
    'ReorderSort': 'Sort and reorder relation',
    'CsvReader': 'Read CSV data',
    # Types
    'Int': 'Integer type',
    'Float': 'Float type',
    'String': 'String type',
    'Bool': 'Boolean type',
    'Bytes': 'Bytes type',
    'Uuid': 'UUID type',
    'List': 'List type',
    'Validity': 'Validity (timestamp) type',
    # Keywords
    'not': 'Negate a clause',
    'or': 'Disjunction of clauses',
    'and': 'Conjunction of clauses',
    'in': 'Unify variable with list elements',
    'null': 'Null literal',
    'true': 'Boolean true',
    'false': 'Boolean false',
    'default': 'Default value for column',
    'none': 'Assert no rows exist',
    'some': 'Assert at least one row exists',
}


def get_context(text: str, cursor_pos: int):
    """Analyze the text around the cursor to determine completion context."""
    text_before = text[:cursor_pos]

    # Check if we're at the start of a line (after optional whitespace)
    lines = text_before.split('\n')
    current_line = lines[-1] if lines else ''
    stripped = current_line.lstrip()

    # System op context: starts with ::
    if stripped.startswith('::'):
        return 'system_op'

    # Query option context: starts with :
    if stripped.startswith(':') and not stripped.startswith('::'):
        return 'query_option'

    # After <~ we expect an algorithm
    if re.search(r'<~\s*\w*$', text_before):
        return 'algorithm'

    # After := we're in rule body
    if ':=' in text_before.split('\n')[-1] or any(':=' in l for l in text_before.split('\n')[:-1]):
        # Check if we're inside a function call
        if re.search(r'\w+\s*\([^)]*$', text_before):
            return 'function_arg'
        return 'rule_body'

    # After [ in rule head, we might be typing an aggregation
    if re.search(r'\w+\s*\[[^\]]*$', text_before):
        # Check if we're in rule head (before :=)
        last_line = text_before.split('\n')[-1]
        if ':=' not in last_line:
            return 'rule_head'

    # In a function call
    if re.search(r'\w+\s*\([^)]*$', text_before):
        return 'function_arg'

    # Default: general expression context
    return 'general'


class CozoScriptCompleter(Completer):
    """Context-aware completer for CozoScript."""

    def __init__(self):
        self.user_relations = []  # Relations defined in current session
        self.user_variables = []  # Variables seen in current query

    def get_completions(self, document: Document, complete_event: CompleteEvent) -> Iterable[Completion]:
        text = document.text_before_cursor
        word_before_cursor = document.get_word_before_cursor(WORD=False)

        # Get the word being typed (including special chars like : and ::)
        # Find the current token
        match = re.search(r'(::?\w*|:\w+|\w+)$', text)
        if match:
            current_word = match.group(1)
        else:
            current_word = word_before_cursor

        context = get_context(text, len(text))

        completions = []

        # System op completions
        if current_word.startswith('::'):
            for op in SYSTEM_OPS:
                if op.startswith(current_word):
                    meta = COMPLETION_META.get(op, 'System operation')
                    completions.append(Completion(
                        op[len(current_word):],
                        start_position=0,
                        display=op,
                        display_meta=meta,
                        style='class:completion.system_op',
                    ))
            return completions

        # Query option completions
        if current_word.startswith(':') and not current_word.startswith('::'):
            for opt in QUERY_OPTIONS:
                if opt.startswith(current_word):
                    meta = COMPLETION_META.get(opt, 'Query option')
                    completions.append(Completion(
                        opt[len(current_word):],
                        start_position=0,
                        display=opt,
                        display_meta=meta,
                        style='class:completion.query_option',
                    ))
            return completions

        # Algorithm completions (after <~)
        if context == 'algorithm':
            for algo in ALGORITHMS:
                if algo.lower().startswith(current_word.lower()):
                    meta = COMPLETION_META.get(algo, 'Graph algorithm')
                    completions.append(Completion(
                        algo[len(current_word):],
                        start_position=0,
                        display=algo,
                        display_meta=meta,
                        style='class:completion.algorithm',
                    ))
            return completions

        # Rule head: aggregation operators
        if context == 'rule_head':
            for agg in AGGREGATION_OPS:
                if agg.startswith(current_word):
                    meta = COMPLETION_META.get(agg, 'Aggregation operator')
                    completions.append(Completion(
                        agg[len(current_word):] + '(',
                        start_position=0,
                        display=agg + '(...)',
                        display_meta=meta,
                        style='class:completion.aggregation',
                    ))
            return completions

        # General completions: functions, keywords, aggregations, types
        if not current_word:
            return completions

        # Functions
        for fn in FUNCTIONS:
            if fn.startswith(current_word):
                meta = COMPLETION_META.get(fn, 'Function')
                completions.append(Completion(
                    fn[len(current_word):] + '(',
                    start_position=0,
                    display=fn + '(...)',
                    display_meta=meta,
                    style='class:completion.function',
                ))

        # Aggregation operators (also usable as functions)
        for agg in AGGREGATION_OPS:
            if agg.startswith(current_word):
                meta = COMPLETION_META.get(agg, 'Aggregation')
                completions.append(Completion(
                    agg[len(current_word):] + '(',
                    start_position=0,
                    display=agg + '(...)',
                    display_meta=meta,
                    style='class:completion.aggregation',
                ))

        # Keywords
        for kw in KEYWORDS:
            if kw.startswith(current_word):
                meta = COMPLETION_META.get(kw, 'Keyword')
                completions.append(Completion(
                    kw[len(current_word):],
                    start_position=0,
                    display=kw,
                    display_meta=meta,
                    style='class:completion.keyword',
                ))

        # Column types (after : in relation spec)
        if re.search(r':\s*\w*$', text):
            for t in COL_TYPES:
                if t.startswith(current_word):
                    meta = COMPLETION_META.get(t, 'Column type')
                    completions.append(Completion(
                        t[len(current_word):],
                        start_position=0,
                        display=t,
                        display_meta=meta,
                        style='class:completion.type',
                    ))

        # Algorithms (also completable in general context)
        for algo in ALGORITHMS:
            if algo.startswith(current_word):
                meta = COMPLETION_META.get(algo, 'Algorithm')
                completions.append(Completion(
                    algo[len(current_word):] + '(',
                    start_position=0,
                    display=algo + '(...)',
                    display_meta=meta,
                    style='class:completion.algorithm',
                ))

        # User-defined relations
        for rel in self.user_relations:
            if rel.startswith(current_word):
                completions.append(Completion(
                    rel[len(current_word):],
                    start_position=0,
                    display=rel,
                    display_meta='User relation',
                    style='class:completion.relation',
                ))

        return completions

    def extract_relations(self, text: str):
        """Extract relation names from the current text for completion."""
        # Find :create, :put, :rm patterns
        relations = set()
        for match in re.finditer(r':(create|put|rm|replace|ensure)\s+(\w[\w.]*)', text):
            relations.add(match.group(2))
        # Find *rel patterns
        for match in re.finditer(r'\*(\w[\w.]*)', text):
            relations.add(match.group(1))
        self.user_relations = list(relations)


# ============================================================
# Example queries
# ============================================================

EXAMPLES = [
    {
        'name': '01. Hello World',
        'code': '?[] <- [["Hello", "World", "from CozoScript!"]]',
        'desc': 'A simple constant rule returning a greeting',
    },
    {
        'name': '02. Basic Query',
        'code': '''?[name, age] := *person{name, age}, age > 18
:limit 10''',
        'desc': 'Query a stored relation with a filter',
    },
    {
        'name': '03. Aggregation',
        'code': '''?[department, count(employee), sum(salary)] :=
    *personnel{department, employee, salary}
:sort -count(employee)''',
        'desc': 'Count and sum with grouping',
    },
    {
        'name': '04. Recursive Path',
        'code': '''reachable[from, to] := *edge{from, to}
reachable[from, to] := reachable[from, mid], *edge{from: mid, to}
?[from, to] := reachable[from, to]''',
        'desc': 'Recursive transitive closure',
    },
    {
        'name': '05. Shortest Path',
        'code': '''shortest_dist[dest, min(dist)] :=
    *route{source: 'A', destination: dest, distance: dist}
shortest_dist[dest, min(dist)] :=
    shortest_dist[mid, prev_dist],
    *route{source: mid, destination: dest, distance: d},
    dist = prev_dist + d
?[dest, dist] := shortest_dist[dest, dist]
:sort dist''',
        'desc': 'Dijkstra-style shortest path via recursion',
    },
    {
        'name': '06. PageRank',
        'code': '''?[node, rank] <~ PageRank(*edge[], theta: 0.85, iterations: 20)
:sort -rank
:limit 10''',
        'desc': 'PageRank algorithm on a graph',
    },
    {
        'name': '07. Create & Insert',
        'code': '''{
    ?[name, age, email] <- [
        ["Alice", 30, "alice@example.com"],
        ["Bob", 25, "bob@example.com"],
        ["Carol", 35, "carol@example.com"]
    ]
    :create person {name: String => age: Int, email: String}
}''',
        'desc': 'Create a stored relation and insert data',
    },
    {
        'name': '08. Transaction Chain',
        'code': '''{
    ?[a, b] <- [[1, "one"], [2, "two"]]
    :put rel {a => b}
}
{
    ?[a] <- [[3]]
    :rm rel {a}
}
{
    ?[a, b] <- [[4, "four"]]
    :ensure rel {a => b}
}''',
        'desc': 'Atomic transaction with multiple operations',
    },
    {
        'name': '09. Negation & Disjunction',
        'code': '''active_user[id] := *user{id, status: "active"}
premium_user[id] := *user{id, tier: "premium"}
?[id] := active_user[id] or premium_user[id]
?[id] := *user{id}, not active_user[id], not premium_user[id]''',
        'desc': 'Negation and disjunction in rules',
    },
    {
        'name': '10. String Functions',
        'code': '''?[name, upper_name, name_len] :=
    *person{name},
    upper_name = uppercase(name),
    name_len = length(name),
    starts_with(name, "A")''',
        'desc': 'String manipulation functions',
    },
    {
        'name': '11. List Operations',
        'code': '''?[id, tags, tag_count, first_tag] :=
    *article{id, tags},
    is_list(tags),
    tag_count = length(tags),
    first_tag = first(tags)
:sort -tag_count''',
        'desc': 'Working with list-type columns',
    },
    {
        'name': '12. Time Travel Query',
        'code': '''?[name, salary, ts] :=
    *employee_history{name, salary, ts},
    ts >= parse_timestamp("2023-01-01T00:00:00Z")
:sort ts''',
        'desc': 'Query with timestamp filtering',
    },
    {
        'name': '13. Graph BFS',
        'code': '''?[node, depth] <~ BFS(
    *graph_edges[],
    starting: [["root_node"]],
    max_depth: 5
)''',
        'desc': 'Breadth-first search on a graph',
    },
    {
        'name': '14. Community Detection',
        'code': '''?[community, node] <~ CommunityDetectionLouvain(
    *social_edges[],
    undirected: true,
    max_iter: 100
)
:sort community''',
        'desc': 'Louvain community detection algorithm',
    },
    {
        'name': '15. Yield & Chain',
        'code': '''{
    ?[id, score] := *product{id, score}
    :sort -score
    :limit 5
    :yield top_products
}
{
    ?[id, score, category] :=
        top_products[id, score],
        *product{id, category}
}''',
        'desc': 'Chain queries using :yield',
    },
]


# ============================================================
# TUI Application
# ============================================================

STYLE = Style.from_dict({
    # Editor
    'editor': 'bg:#1e1e2e fg:#cdd6f4',
    'editor.prompt': 'bold fg:#89b4fa',

    # Syntax highlighting
    'keyword': 'bold fg:#cba6f7',
    'operator': 'fg:#89dceb',
    'entry_rule': 'bold fg:#f38ba8',
    'literal.null': 'fg:#f38ba8',
    'literal.bool': 'fg:#fab387',
    'literal.number': 'fg:#a6e3a1',
    'literal.string': 'fg:#a6e3a1',
    'literal.string.escape': 'fg:#94e2d5',
    'rule.name': 'bold fg:#89b4fa',
    'aggregation': 'fg:#f9e2af',
    'algorithm': 'bold fg:#f9e2af',
    'function': 'fg:#89dceb',
    'query_option.keyword': 'bold fg:#cba6f7',
    'system_op': 'bold fg:#f38ba8',
    'system_op.prefix': 'bold fg:#f38ba8',
    'stored_relation.star': 'bold fg:#f38ba8',
    'stored_relation.name': 'fg:#74c7ec',
    'type': 'fg:#fab387',
    'comment': 'italic fg:#585b70',
    'error': 'bg:#f38ba8 fg:#1e1e2e',

    # Completion menu
    'completion-menu': 'bg:#313244 fg:#cdd6f4',
    'completion-menu.completion': 'bg:#313244 fg:#cdd6f4',
    'completion-menu.completion.current': 'bg:#89b4fa fg:#1e1e2e bold',
    'completion-menu.meta.completion': 'bg:#1e1e2e fg:#585b70',
    'completion-menu.meta.completion.current': 'bg:#74c7ec fg:#1e1e2e',
    'completion.system_op': 'fg:#f38ba8',
    'completion.query_option': 'fg:#cba6f7',
    'completion.algorithm': 'fg:#f9e2af bold',
    'completion.aggregation': 'fg:#f9e2af',
    'completion.function': 'fg:#89dceb',
    'completion.keyword': 'fg:#cba6f7',
    'completion.type': 'fg:#fab387',
    'completion.relation': 'fg:#74c7ec',

    # UI elements
    'header': 'bg:#181825 fg:#89b4fa bold',
    'status': 'bg:#313244 fg:#cdd6f4',
    'status.key': 'bg:#313244 fg:#89b4fa bold',
    'status.mode': 'bg:#89b4fa fg:#1e1e2e bold',
    'sidebar': 'bg:#181825 fg:#a6adc8',
    'sidebar.title': 'bg:#181825 fg:#89b4fa bold',
    'sidebar.selected': 'bg:#313244 fg:#cdd6f4 bold',
    'sidebar.item': 'fg:#a6adc8',
    'output': 'bg:#11111b fg:#a6e3a1',
    'output.error': 'bg:#11111b fg:#f38ba8',
    'output.title': 'bg:#11111b fg:#89b4fa bold',
    'frame.border': 'fg:#313244',
    'frame.label': 'fg:#89b4fa bold',
    'scrollbar': 'bg:#313244',
    'scrollbar.button': 'bg:#585b70',
    'info': 'fg:#585b70',
})


class CozoTUI:
    """The main CozoScript TUI application."""

    def __init__(self):
        self.completer = CozoScriptCompleter()
        self.lexer = CozoScriptLexer()
        self.current_example_idx = 0
        self.output_text = self._get_welcome_text()
        self.mode = 'editor'  # 'editor' or 'examples'
        self.history_file = os.path.expanduser('~/.cozo_history')

        # Build the application
        self._build_app()

    def _get_welcome_text(self) -> str:
        return """Welcome to the CozoScript TUI!

Features:
  • Tree-sitter powered syntax highlighting
  • Context-aware tab-complete autocomplete
  • Press Tab to trigger completions
  • Press Ctrl+E to browse examples
  • Press Ctrl+L to load selected example
  • Press Ctrl+R to run (simulated)
  • Press Ctrl+C or Ctrl+Q to quit

Type a CozoScript query below and press Tab for completions.
"""

    def _build_app(self):
        """Build the prompt_toolkit Application."""
        kb = KeyBindings()

        # Main editor buffer
        self.editor_buffer = Buffer(
            name='editor',
            multiline=True,
            completer=self.completer,
            history=FileHistory(self.history_file),
            complete_while_typing=False,
        )

        # Output buffer
        self.output_buffer = Buffer(name='output')
        self.output_buffer.set_document(Document(self.output_text))
        self.output_buffer.read_only = lambda: True

        # Example list buffer
        self.example_buffer = Buffer(name='examples')
        self._update_example_list()
        self.example_buffer.read_only = lambda: True

        # Key bindings
        @kb.add('c-q')
        @kb.add('c-c')
        def _quit(event):
            event.app.exit()

        @kb.add('c-r', filter=has_focus('editor'))
        def _run(event):
            code = self.editor_buffer.text
            self._run_query(code)

        @kb.add('c-e')
        def _toggle_examples(event):
            if self.mode == 'editor':
                self.mode = 'examples'
                event.app.layout.focus('examples')
            else:
                self.mode = 'editor'
                event.app.layout.focus('editor')
            self._refresh_status()

        @kb.add('c-l', filter=has_focus('examples'))
        def _load_example(event):
            example = EXAMPLES[self.current_example_idx]
            self.editor_buffer.set_document(Document(example['code']))
            self.mode = 'editor'
            event.app.layout.focus('editor')
            self._set_output(f"Loaded: {example['name']}\n\n{example['desc']}")

        @kb.add('up', filter=has_focus('examples'))
        def _example_up(event):
            if self.current_example_idx > 0:
                self.current_example_idx -= 1
                self._update_example_list()

        @kb.add('down', filter=has_focus('examples'))
        def _example_down(event):
            if self.current_example_idx < len(EXAMPLES) - 1:
                self.current_example_idx += 1
                self._update_example_list()

        @kb.add('enter', filter=has_focus('examples'))
        def _select_example(event):
            example = EXAMPLES[self.current_example_idx]
            self.editor_buffer.set_document(Document(example['code']))
            self.mode = 'editor'
            event.app.layout.focus('editor')
            self._set_output(f"Loaded: {example['name']}\n\n{example['desc']}")

        @kb.add('tab', filter=has_focus('editor'))
        def _tab_complete(event):
            # Update relations from current text
            self.completer.extract_relations(self.editor_buffer.text)
            # Trigger completion
            buff = event.app.current_buffer
            if buff.complete_state:
                buff.complete_next()
            else:
                buff.start_completion(select_first=False)

        @kb.add('s-tab', filter=has_focus('editor'))
        def _shift_tab(event):
            buff = event.app.current_buffer
            if buff.complete_state:
                buff.complete_previous()

        # Status bar text
        self.status_text = 'Ready'

        def get_status():
            mode_text = ' EXAMPLES ' if self.mode == 'examples' else ' EDITOR '
            return FormattedText([
                ('class:status.mode', mode_text),
                ('class:status', '  '),
                ('class:status.key', 'Tab'),
                ('class:status', ':complete  '),
                ('class:status.key', 'Ctrl+R'),
                ('class:status', ':run  '),
                ('class:status.key', 'Ctrl+E'),
                ('class:status', ':examples  '),
                ('class:status.key', 'Ctrl+L'),
                ('class:status', ':load  '),
                ('class:status.key', 'Ctrl+Q'),
                ('class:status', ':quit  '),
                ('class:info', f'  {self.status_text}'),
            ])

        def get_header():
            return FormattedText([
                ('class:header', '  CozoScript TUI  '),
                ('class:header', '  Tree-sitter Syntax Highlighting + Autocomplete  '),
            ])

        # Layout
        editor_window = Window(
            content=BufferControl(
                buffer=self.editor_buffer,
                lexer=self.lexer,
                include_default_input_processors=True,
                focusable=True,
            ),
            height=D(preferred=15, min=8),
        )

        output_window = Window(
            content=BufferControl(
                buffer=self.output_buffer,
                focusable=False,
            ),
            height=D(preferred=12, min=5),
        )

        example_window = Window(
            content=BufferControl(
                buffer=self.example_buffer,
                focusable=True,
            ),
            width=D(preferred=35, max=40),
        )

        # Main layout with floating completion menu
        body = FloatContainer(
            content=HSplit([
                Window(
                    content=FormattedTextControl(get_header),
                    height=1,
                ),
                VSplit([
                    HSplit([
                        Frame(
                            editor_window,
                            title='CozoScript Editor  (Tab=complete, Ctrl+R=run)',
                            style='class:frame',
                        ),
                        Frame(
                            output_window,
                            title='Output',
                            style='class:frame',
                        ),
                    ]),
                    ConditionalContainer(
                        content=Frame(
                            example_window,
                            title='Examples  (↑↓=navigate, Enter=load)',
                            style='class:frame',
                        ),
                        filter=Condition(lambda: self.mode == 'examples'),
                    ),
                ]),
                Window(
                    content=FormattedTextControl(get_status),
                    height=1,
                ),
            ]),
            floats=[
                Float(
                    xcursor=True,
                    ycursor=True,
                    content=CompletionsMenu(max_height=12, scroll_offset=2),
                ),
            ],
        )

        layout = Layout(body, focused_element=editor_window)

        self.app = Application(
            layout=layout,
            key_bindings=kb,
            style=STYLE,
            full_screen=True,
            mouse_support=True,
        )

    def _update_example_list(self):
        """Update the example list buffer."""
        lines = []
        for i, ex in enumerate(EXAMPLES):
            if i == self.current_example_idx:
                lines.append(f'> {ex["name"]}')
            else:
                lines.append(f'  {ex["name"]}')
        text = '\n'.join(lines)
        self.example_buffer.read_only = lambda: False
        self.example_buffer.set_document(Document(text))
        self.example_buffer.read_only = lambda: True

    def _set_output(self, text: str):
        """Set the output buffer text."""
        self.output_buffer.read_only = lambda: False
        self.output_buffer.set_document(Document(text))
        self.output_buffer.read_only = lambda: True

    def _refresh_status(self):
        pass

    def _run_query(self, code: str):
        """Simulate running a CozoScript query."""
        if not code.strip():
            self._set_output('No query to run.')
            return

        # Parse and analyze
        source = code.encode('utf-8')
        tree = _parser.parse(source)

        if tree.root_node.has_error:
            self._set_output(
                f'Parse error in query:\n\n{code}\n\n'
                'The query contains syntax errors (shown in red in the editor).'
            )
            self.status_text = 'Parse error'
        else:
            # Simulate successful parse
            node_types = set()
            def collect_types(n):
                node_types.add(n.type)
                for c in n.children:
                    collect_types(c)
            collect_types(tree.root_node)

            output = f'Query parsed successfully!\n\n'
            output += f'Parse tree root: {tree.root_node.type}\n'
            output += f'Node count: {tree.root_node.child_count}\n\n'
            output += f'Detected constructs:\n'

            if 'inline_rule' in node_types:
                output += '  • Inline rules (:=)\n'
            if 'fixed_rule' in node_types:
                output += '  • Fixed rules (<~)\n'
            if 'const_rule' in node_types:
                output += '  • Constant rules (<-)\n'
            if 'aggregation_expr' in node_types:
                output += '  • Aggregations\n'
            if 'stored_relation_application' in node_types:
                output += '  • Stored relation access (*rel)\n'
            if 'system_op' in node_types or any(t.startswith('sys_') for t in node_types):
                output += '  • System operations (::)\n'
            if any(t.startswith('opt_') for t in node_types):
                output += '  • Query options (:limit, :sort, etc.)\n'

            output += f'\n(In a real CozoDB connection, this would execute the query.)'
            self._set_output(output)
            self.status_text = 'Query OK'

    def run(self):
        """Run the TUI application."""
        self.app.run()


def main():
    app = CozoTUI()
    app.run()


if __name__ == '__main__':
    main()
