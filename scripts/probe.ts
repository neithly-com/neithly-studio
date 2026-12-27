const headers = { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "content-type": "application/json" };
const rest = async (path: string) => {
  const response = await fetch(`https://api.github.com/repos/neithly-com/neithly-studio/${path}`, { headers });
  console.log("REST", response.status, path, "left", response.headers.get("x-ratelimit-remaining"));
  return (await response.json()) as any;
};
const graphql = async (query: string, variables = {}) => {
  const response = await fetch("https://api.github.com/graphql", { method: "POST", headers, body: JSON.stringify({ query, variables }) });
  console.log("GRAPHQL", response.status, "limit", response.headers.get("x-ratelimit-limit"), "left", response.headers.get("x-ratelimit-remaining"));
  const result = (await response.json()) as any;
  if (result.errors) console.log("ERRORS", JSON.stringify(result.errors));
  return result.data;
};
const data = await graphql(`{
  rateLimit { cost remaining limit }
  repository(owner: "neithly-com", name: "neithly-studio") {
    pullRequests(states: OPEN, baseRefName: "dev", first: 25) {
      pageInfo { hasNextPage endCursor }
      nodes { number headRefOid
        commits(last: 1) { nodes { commit { oid status { context(name: "reviewer-approval") { state } } } } }
        reviews(last: 100) { nodes { author { login __typename } state body submittedAt commit { oid } } } } }
    p2170: pullRequest(number: 2170) { headRefOid reviews(last: 100) { nodes { author { login __typename } state body commit { oid } } } }
    i1591: issue(number: 1591) { subIssues(first: 100) { totalCount nodes { number state stateReason closedAt } } }
  }
}`);
console.log(JSON.stringify(data.rateLimit));
const shape = (nodes: any[]) => nodes.map((r) => `${r.author?.__typename === "Bot" ? `${r.author.login}[bot]` : r.author?.login}|${r.state}|${r.commit?.oid}|${(r.body ?? "").length}`);
const same = (a: string[], b: string[]) => (a.join("\n") === b.join("\n") ? "SAME" : `DIFFERENT\n${a.join("\n")}\n--\n${b.join("\n")}`);
const p = data.repository.p2170;
const reviews = await rest("pulls/2170/reviews?per_page=100");
console.log("2170", reviews.length, same(shape(p.reviews.nodes), reviews.map((r: any) => `${r.user?.login}|${r.state}|${r.commit_id}|${(r.body ?? "").length}`)));
console.log(shape(p.reviews.nodes).join("\n"));
for (const pull of data.repository.pullRequests.nodes.slice(0, 6)) {
  const commit = pull.commits.nodes[0].commit;
  const { statuses } = await rest(`commits/${pull.headRefOid}/status?per_page=100`);
  const list = await rest(`pulls/${pull.number}/reviews?per_page=100`);
  console.log(pull.number, "head", commit.oid === pull.headRefOid, commit.status?.context?.state, statuses.find((s: any) => s.context === "reviewer-approval")?.state,
    same(shape(pull.reviews.nodes), list.map((r: any) => `${r.user?.login}|${r.state}|${r.commit_id}|${(r.body ?? "").length}`)));
}
const children = await rest("issues/1591/sub_issues?per_page=100");
const sub = data.repository.i1591.subIssues;
console.log("1591", sub.totalCount, same(sub.nodes.map((c: any) => `${c.number}|${c.state.toLowerCase()}|${c.stateReason?.toLowerCase()}|${c.closedAt}`), children.map((c: any) => `${c.number}|${c.state}|${c.state_reason ?? undefined}|${c.closed_at}`)));
