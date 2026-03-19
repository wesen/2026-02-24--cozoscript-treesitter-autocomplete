export const EXAMPLES = [
  {
    name: "01. Hello World",
    code: '?[] <- [["Hello", "World", "from CozoScript!"]]',
    desc: "A simple constant rule returning a greeting",
  },
  {
    name: "02. Basic Query",
    code: '?[name, age] := *person{name, age}, age > 18\n:limit 10',
    desc: "Query a stored relation with a filter",
  },
  {
    name: "03. Aggregation",
    code: '?[department, count(employee), sum(salary)] :=\n    *personnel{department, employee, salary}\n:sort -count(employee)',
    desc: "Count and sum with grouping",
  },
  {
    name: "04. Recursive Path",
    code: 'reachable[from, to] := *edge{from, to}\nreachable[from, to] := reachable[from, mid], *edge{from: mid, to}\n?[from, to] := reachable[from, to]',
    desc: "Recursive transitive closure",
  },
  {
    name: "05. Shortest Path",
    code: 'shortest_dist[dest, min(dist)] :=\n    *route{source: \'A\', destination: dest, distance: dist}\nshortest_dist[dest, min(dist)] :=\n    shortest_dist[mid, prev_dist],\n    *route{source: mid, destination: dest, distance: d},\n    dist = prev_dist + d\n?[dest, dist] := shortest_dist[dest, dist]\n:sort dist',
    desc: "Dijkstra-style shortest path via recursion",
  },
  {
    name: "06. PageRank",
    code: '?[node, rank] <~ PageRank(\n    *edge[],\n    theta: 0.85,\n    iterations: 20\n)\n:sort -rank\n:limit 10',
    desc: "PageRank algorithm on a graph",
  },
  {
    name: "07. Create & Insert",
    code: '{\n    ?[name, age, email] <- [\n        ["Alice", 30, "alice@example.com"],\n        ["Bob", 25, "bob@example.com"],\n        ["Carol", 35, "carol@example.com"]\n    ]\n    :create person {name: String => age: Int, email: String}\n}',
    desc: "Create a stored relation and insert data",
  },
  {
    name: "08. Transaction Chain",
    code: '{\n    ?[a, b] <- [[1, "one"], [2, "two"]]\n    :put rel {a => b}\n}\n{\n    ?[a] <- [[3]]\n    :rm rel {a}\n}\n{\n    ?[a, b] <- [[4, "four"]]\n    :ensure rel {a => b}\n}',
    desc: "Atomic transaction with multiple operations",
  },
  {
    name: "09. Negation & Disjunction",
    code: 'active_user[id] := *user{id, status: "active"}\npremium_user[id] := *user{id, tier: "premium"}\n?[id] := active_user[id] or premium_user[id]',
    desc: "Negation and disjunction in rules",
  },
  {
    name: "10. String Functions",
    code: '?[name, upper_name, name_len] :=\n    *person{name},\n    upper_name = uppercase(name),\n    name_len = length(name),\n    starts_with(name, "A")',
    desc: "String manipulation functions",
  },
  {
    name: "11. List Operations",
    code: '?[id, tags, tag_count, first_tag] :=\n    *article{id, tags},\n    is_list(tags),\n    tag_count = length(tags),\n    first_tag = first(tags)\n:sort -tag_count',
    desc: "Working with list-type columns",
  },
  {
    name: "12. Graph BFS",
    code: '?[node, depth] <~ BFS(\n    *graph_edges[],\n    starting: [["root_node"]],\n    max_depth: 5\n)',
    desc: "Breadth-first search on a graph",
  },
  {
    name: "13. Community Detection",
    code: '?[community, node] <~ CommunityDetectionLouvain(\n    *social_edges[],\n    undirected: true,\n    max_iter: 100\n)\n:sort community',
    desc: "Louvain community detection algorithm",
  },
  {
    name: "14. Yield & Chain",
    code: '{\n    ?[id, score] := *product{id, score}\n    :sort -score\n    :limit 5\n    :yield top_products\n}\n{\n    ?[id, score, category] :=\n        top_products[id, score],\n        *product{id, category}\n}',
    desc: "Chain queries using :yield",
  },
  {
    name: "15. Fraud Detection",
    code: '# Per-user statistics\nuser_stats[user_id, mean(amount), std_dev(amount)] :=\n    *transaction{user_id, amount}\n\n# Find outliers\n?[user_id, tx_id, amount, avg, deviation] :=\n    *transaction{user_id, tx_id, amount},\n    user_stats[user_id, avg, sd],\n    deviation = abs(amount - avg) / sd,\n    deviation > 3.0\n:sort -deviation',
    desc: "Unusual transaction pattern detection",
  },
];
