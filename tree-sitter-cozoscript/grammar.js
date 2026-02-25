/**
 * Tree-sitter grammar for CozoScript
 * CozoScript is a Datalog dialect used by the CozoDB database.
 * Based on The CozoScript Manual, Release 0.4.0
 */

module.exports = grammar({
  name: 'cozoscript',

  extras: $ => [
    /\s/,
    $.comment,
  ],

  word: $ => $.identifier,

  conflicts: $ => [
    [$.rule_head_var, $.expression],
    [$.function_name, $.identifier],
    [$.algorithm_name, $.identifier],
    [$.aggregation_op, $.identifier],
    [$.bare_query],
  ],

  rules: {
    // Top-level: a script is one or more statements (system ops or query blocks)
    source_file: $ => repeat1(
      choice(
        $.system_op,
        $.query_block,
      )
    ),

    // -------------------------
    // Comments
    // -------------------------
    comment: $ => token(choice(
      seq('#', /.*/),
      seq('//', /.*/)
    )),

    // -------------------------
    // System operations (start with ::)
    // -------------------------
    system_op: $ => choice(
      $.sys_relations,
      $.sys_columns,
      $.sys_remove,
      $.sys_rename,
      $.sys_show_triggers,
      $.sys_set_triggers,
      $.sys_access_level,
      $.sys_running,
      $.sys_kill,
      $.sys_compact,
      $.sys_explain,
    ),

    sys_relations: $ => seq('::', 'relations'),
    sys_columns: $ => seq('::', 'columns', $.relation_name),
    sys_remove: $ => seq('::', 'remove', $.relation_name_list),
    sys_rename: $ => seq('::', 'rename', $.rename_pair, repeat(seq(',', $.rename_pair))),
    rename_pair: $ => seq($.relation_name, '->', $.relation_name),
    sys_show_triggers: $ => seq('::', 'show_triggers', $.relation_name),
    sys_set_triggers: $ => seq('::', 'set_triggers', $.relation_name, repeat($.trigger_clause)),
    trigger_clause: $ => seq('on', $.trigger_event, '{', $.bare_query, '}'),
    trigger_event: $ => choice('put', 'rm', 'replace'),
    sys_access_level: $ => seq('::', 'access_level', $.access_level, $.relation_name_list),
    access_level: $ => choice('normal', 'protected', 'read_only', 'hidden'),
    sys_running: $ => seq('::', 'running'),
    sys_kill: $ => seq('::', 'kill', $.expression),
    sys_compact: $ => seq('::', 'compact'),
    sys_explain: $ => seq('::', 'explain', '{', $.bare_query, '}'),

    relation_name_list: $ => seq($.relation_name, repeat(seq(',', $.relation_name))),

    // -------------------------
    // Query blocks
    // -------------------------
    query_block: $ => choice(
      $.braced_query,
      $.bare_query,
    ),

    braced_query: $ => seq('{', $.bare_query, '}'),

    bare_query: $ => seq(
      $.rule_def,
      repeat($.rule_def),
      repeat($.query_option),
    ),

    // -------------------------
    // Rule definitions
    // -------------------------
    rule_def: $ => choice(
      $.inline_rule,
      $.fixed_rule,
      $.const_rule,
    ),

    // Inline rule: head[vars] := body
    inline_rule: $ => seq(
      $.rule_head,
      ':=',
      $.rule_body,
    ),

    // Fixed rule: head[] <~ Algorithm(...)
    fixed_rule: $ => seq(
      $.rule_head,
      '<~',
      $.fixed_rule_body,
    ),

    // Constant rule: head[vars] <- [[...], ...]
    const_rule: $ => seq(
      $.rule_head,
      '<-',
      $.list_literal,
    ),

    // Rule head: name[vars] or ?[vars]
    rule_head: $ => seq(
      $.rule_name,
      '[',
      optional($.rule_head_args),
      ']',
    ),

    rule_name: $ => choice(
      field('entry', '?'),
      field('name', $.identifier),
    ),

    rule_head_args: $ => seq(
      $.rule_head_var,
      repeat(seq(',', $.rule_head_var)),
    ),

    // Rule head variable: aggregation or plain identifier
    rule_head_var: $ => choice(
      $.aggregation_expr,
      $.identifier,
      '_',
    ),

    aggregation_expr: $ => seq(
      $.aggregation_op,
      '(',
      $.expression,
      ')',
    ),

    aggregation_op: $ => choice(
      'min', 'max',
      'union', 'intersection',
      'choice', 'min_cost', 'shortest', 'bit_and', 'bit_or',
      'count', 'count_unique', 'collect', 'unique', 'group_count',
      'bit_xor', 'latest_by', 'smallest_by', 'choice_rand',
      'mean', 'sum', 'product', 'variance', 'std_dev',
    ),

    // -------------------------
    // Rule body (inline rules)
    // -------------------------
    rule_body: $ => seq(
      $.disjunction,
    ),

    disjunction: $ => seq(
      $.conjunction,
      repeat(seq('or', $.conjunction)),
    ),

    conjunction: $ => seq(
      $.clause,
      repeat(seq(choice(',', 'and'), $.clause)),
    ),

    clause: $ => choice(
      $.negated_clause,
      $.atom,
    ),

    negated_clause: $ => seq('not', $.atom),

    atom: $ => choice(
      $.stored_relation_application,
      $.rule_application,
      $.unification_atom,
      $.in_atom,
      $.expression_atom,
    ),

    // Rule application: rule_name[bindings] or ?[bindings]
    rule_application: $ => seq(
      choice($.identifier, '_new', '_old'),
      '[',
      optional($.binding_list),
      ']',
    ),

    // Stored relation application: *rel[bindings] or *rel{col: bind}
    stored_relation_application: $ => seq(
      '*',
      $.relation_name,
      choice(
        seq('[', optional($.binding_list), ']'),
        seq('{', optional($.named_binding_list), '}'),
      ),
    ),

    binding_list: $ => seq(
      $.binding,
      repeat(seq(',', $.binding)),
    ),

    binding: $ => choice(
      $.identifier,
      '_',
      $.literal,
    ),

    named_binding_list: $ => seq(
      $.named_binding,
      repeat(seq(',', $.named_binding)),
    ),

    named_binding: $ => choice(
      seq($.identifier, ':', $.binding),
      $.identifier,
    ),

    // Expression atom (filter): expr evaluating to bool
    expression_atom: $ => $.expression,

    // Unification atom: var = expr
    unification_atom: $ => seq(
      $.identifier,
      '=',
      $.expression,
    ),

    // In atom: var in list_expr
    in_atom: $ => seq(
      $.identifier,
      'in',
      $.expression,
    ),

    // -------------------------
    // Fixed rule body
    // -------------------------
    fixed_rule_body: $ => seq(
      $.algorithm_name,
      '(',
      optional($.fixed_rule_args),
      ')',
    ),

    algorithm_name: $ => choice(
      'Constant', 'ReorderSort', 'CsvReader',
      'ConnectedComponents', 'StronglyConnectedComponents', 'SCC',
      'ShortestPathDijkstra', 'ShortestPathAStar', 'KShortestPathYen',
      'BreadthFirstSearch', 'BFS', 'DepthFirstSearch', 'DFS',
      'ClusteringCoefficients', 'CommunityDetectionLouvain', 'LabelPropagation',
      'DegreeCentrality', 'PageRank', 'ClosenessCentrality', 'BetweennessCentrality',
      'RandomWalk',
      $.identifier,
    ),

    fixed_rule_args: $ => seq(
      $.fixed_rule_arg,
      repeat(seq(',', $.fixed_rule_arg)),
    ),

    fixed_rule_arg: $ => choice(
      $.named_option,
      $.relation_arg,
    ),

    named_option: $ => seq(
      $.identifier,
      ':',
      $.expression,
    ),

    relation_arg: $ => choice(
      seq('*', $.relation_name, optional(seq('[', optional($.binding_list), ']'))),
      seq($.identifier, '[', optional($.binding_list), ']'),
    ),

    // -------------------------
    // Query options (start with single :)
    // -------------------------
    query_option: $ => choice(
      $.opt_limit,
      $.opt_offset,
      $.opt_timeout,
      $.opt_sleep,
      $.opt_sort,
      $.opt_assert,
      $.opt_create,
      $.opt_put,
      $.opt_rm,
      $.opt_ensure,
      $.opt_ensure_not,
      $.opt_replace,
      $.opt_yield,
    ),

    opt_limit: $ => seq(':limit', $.expression),
    opt_offset: $ => seq(':offset', $.expression),
    opt_timeout: $ => seq(':timeout', $.expression),
    opt_sleep: $ => seq(':sleep', $.expression),
    opt_sort: $ => seq(choice(':sort', ':order'), $.sort_arg_list),
    opt_assert: $ => seq(':assert', choice('none', 'some')),
    opt_create: $ => seq(':create', $.relation_name, $.relation_spec),
    opt_put: $ => seq(':put', $.relation_name, $.relation_spec),
    opt_rm: $ => seq(':rm', $.relation_name, $.relation_spec),
    opt_ensure: $ => seq(':ensure', $.relation_name, $.relation_spec),
    opt_ensure_not: $ => seq(':ensure_not', $.relation_name, $.relation_spec),
    opt_replace: $ => seq(':replace', $.relation_name, $.relation_spec),
    opt_yield: $ => seq(':yield', $.identifier),

    sort_arg_list: $ => seq(
      $.sort_arg,
      repeat(seq(',', $.sort_arg)),
    ),

    sort_arg: $ => seq(
      optional(choice('+', '-')),
      $.expression,
    ),

    // Relation spec: {keys => values} or {cols}
    relation_spec: $ => seq(
      '{',
      $.key_spec,
      optional(seq('=>', $.value_spec)),
      '}',
    ),

    key_spec: $ => seq(
      $.col_spec,
      repeat(seq(',', $.col_spec)),
    ),

    value_spec: $ => seq(
      $.col_spec,
      repeat(seq(',', $.col_spec)),
    ),

    col_spec: $ => seq(
      $.identifier,
      optional($.col_type_annotation),
      optional($.col_default),
    ),

    col_type_annotation: $ => seq(':', $.col_type),

    col_type: $ => seq(
      choice('Int', 'Float', 'String', 'Bool', 'Bytes', 'Uuid', 'List', 'Validity'),
      optional('?'),
    ),

    col_default: $ => seq('default', $.expression),

    // -------------------------
    // Expressions (operator precedence via nesting)
    // -------------------------
    expression: $ => $._or_expr,

    _or_expr: $ => choice(
      $.or_expr,
      $._and_expr,
    ),

    or_expr: $ => seq($._or_expr, '||', $._and_expr),

    _and_expr: $ => choice(
      $.and_expr,
      $._cmp_expr,
    ),

    and_expr: $ => seq($._and_expr, '&&', $._cmp_expr),

    _cmp_expr: $ => choice(
      $.cmp_expr,
      $._mod_expr,
    ),

    cmp_expr: $ => seq($._cmp_expr, choice('>=', '<=', '>', '<'), $._mod_expr),

    _mod_expr: $ => choice(
      $.mod_expr,
      $._eq_expr,
    ),

    mod_expr: $ => seq($._mod_expr, '%', $._eq_expr),

    _eq_expr: $ => choice(
      $.eq_expr,
      $._add_expr,
    ),

    eq_expr: $ => seq($._eq_expr, choice('==', '!='), $._add_expr),

    _add_expr: $ => choice(
      $.add_expr,
      $._mul_expr,
    ),

    add_expr: $ => seq($._add_expr, choice('+', '-', '++'), $._mul_expr),

    _mul_expr: $ => choice(
      $.mul_expr,
      $._pow_expr,
    ),

    mul_expr: $ => seq($._mul_expr, choice('*', '/'), $._pow_expr),

    _pow_expr: $ => choice(
      $.pow_expr,
      $._coalesce_expr,
    ),

    // right-associative
    pow_expr: $ => seq($._unary_expr, '^', $._pow_expr),

    _coalesce_expr: $ => choice(
      $.coalesce_expr,
      $._unary_expr,
    ),

    coalesce_expr: $ => seq($._coalesce_expr, '~', $._unary_expr),

    _unary_expr: $ => choice(
      $.unary_minus,
      $.unary_not,
      $._primary_expr,
    ),

    unary_minus: $ => prec(1, seq('-', $._primary_expr)),
    unary_not: $ => prec(1, seq('!', $._primary_expr)),

    _primary_expr: $ => choice(
      $.literal,
      $.special_form,
      $.function_call,
      $.paren_expr,
      $.list_literal,
      $.identifier,
    ),

    paren_expr: $ => seq('(', $.expression, ')'),

    // -------------------------
    // Function calls
    // -------------------------
    function_call: $ => seq(
      $.function_name,
      '(',
      optional($.arg_list),
      ')',
    ),

    function_name: $ => choice(
      'eq', 'neq', 'gt', 'ge', 'lt', 'le',
      'and', 'or', 'negate', 'assert',
      'add', 'sub', 'mul', 'div', 'minus', 'pow', 'mod',
      'abs', 'signum', 'floor', 'ceil', 'round', 'exp', 'exp2',
      'ln', 'log2', 'log10', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2',
      'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
      'sqrt', 'cbrt', 'hypot', 'haversine', 'haversine_deg_input',
      'deg_to_rad', 'rad_to_deg',
      'length', 'concat', 'str_includes', 'lowercase', 'uppercase',
      'trim', 'trim_start', 'trim_end', 'starts_with', 'ends_with',
      'unicode_normalize', 'chars', 'from_substrings',
      'split', 'slice', 'str_replace',
      'list', 'get', 'first', 'last', 'append', 'prepend',
      'reverse', 'zip', 'flatten', 'compact', 'take', 'drop',
      'chunks', 'chunks_exact', 'windows', 'difference',
      'sorted', 'sort_by',
      'bit_and', 'bit_or', 'bit_xor', 'bit_not', 'bit_shift_left', 'bit_shift_right',
      'encode_base64', 'decode_base64',
      'to_int', 'to_float', 'to_string', 'to_bool', 'to_uuid',
      'is_null', 'is_int', 'is_float', 'is_finite', 'is_infinite', 'is_nan',
      'is_num', 'is_bytes', 'is_list', 'is_string', 'is_uuid',
      'coalesce', 'null_if',
      'rand_float', 'rand_bernoulli', 'rand_int', 'rand_choose',
      'rand_uuid_v1', 'rand_uuid_v4',
      'regex_matches', 'regex_replace', 'regex_replace_all',
      'regex_extract', 'regex_extract_first',
      'now', 'format_timestamp', 'parse_timestamp',
      'max', 'min',
      'union', 'intersection',
      $.identifier,
    ),

    // Special forms: try, if, cond
    special_form: $ => choice(
      $.try_form,
      $.if_form,
      $.cond_form,
    ),

    try_form: $ => seq(
      'try',
      '(',
      $.expression,
      repeat(seq(',', $.expression)),
      ')',
    ),

    if_form: $ => seq(
      'if',
      '(',
      $.expression,
      ',',
      $.expression,
      optional(seq(',', $.expression)),
      ')',
    ),

    cond_form: $ => seq(
      'cond',
      '(',
      $.expression,
      ',',
      $.expression,
      repeat(seq(',', $.expression, ',', $.expression)),
      ')',
    ),

    arg_list: $ => seq(
      $.expression,
      repeat(seq(',', $.expression)),
    ),

    // -------------------------
    // Literals
    // -------------------------
    literal: $ => choice(
      $.null_literal,
      $.bool_literal,
      $.float_literal,
      $.integer_literal,
      $.string_literal,
    ),

    null_literal: $ => 'null',
    bool_literal: $ => choice('true', 'false'),

    integer_literal: $ => token(choice(
      /[0-9][0-9_]*/,
      /0x[0-9a-fA-F][0-9a-fA-F_]*/,
      /0o[0-7][0-7_]*/,
      /0b[01][01_]*/,
    )),

    float_literal: $ => token(choice(
      /[0-9][0-9_]*\.[0-9][0-9_]*/,
      /[0-9][0-9_]*(\.[0-9][0-9_]*)?[eE][+-]?[0-9]+/,
      /\.[0-9][0-9_]*/,
    )),

    string_literal: $ => choice(
      $.double_quoted_string,
      $.single_quoted_string,
      $.raw_string,
    ),

    double_quoted_string: $ => seq(
      '"',
      repeat(choice(
        token.immediate(/[^"\\]+/),
        $.escape_sequence,
      )),
      '"',
    ),

    single_quoted_string: $ => seq(
      "'",
      repeat(choice(
        token.immediate(/[^'\\]+/),
        $.escape_sequence,
      )),
      "'",
    ),

    // Raw strings: ___"content"___  (simplified - just match the outer delimiters)
    raw_string: $ => token(
      /_+"[\s\S]*?"_+/
    ),

    escape_sequence: $ => token.immediate(seq(
      '\\',
      choice(
        /["\\/bfnrt]/,
        /u[0-9a-fA-F]{4}/,
        /u\{[0-9a-fA-F]+\}/,
      )
    )),

    list_literal: $ => seq(
      '[',
      optional(seq(
        $._list_element,
        repeat(seq(',', $._list_element)),
        optional(','),
      )),
      ']',
    ),

    _list_element: $ => choice(
      prec(1, $.list_literal),
      $.expression,
    ),

    // -------------------------
    // Identifiers and names
    // -------------------------
    identifier: $ => /[a-zA-Z_][a-zA-Z0-9_]*/,

    // Relation names can have dots: rel.rev
    relation_name: $ => /[a-zA-Z_][a-zA-Z0-9_]*(\.[a-zA-Z_][a-zA-Z0-9_]*)*/,
  },
});
