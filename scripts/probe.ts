const headers = {
  authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
  "content-type": "application/json",
};
const show = async (path: string) => {
  const response = await fetch(`https://api.github.com/${path}`, { headers });
  const text = await response.text();
  const h = (name: string) => response.headers.get(`x-ratelimit-${name}`);
  console.log(
    new Date().toISOString(),
    response.status,
    path,
    `resource=${h("resource")} limit=${h("limit")} used=${h("used")} left=${h("remaining")} reset=${new Date(Number(h("reset")) * 1000).toISOString()}`,
    response.ok ? "" : text.slice(0, 200),
  );
  return text;
};
const r = "repos/neithly-com/neithly-studio";
console.log(await show("rate_limit"));
for (const path of [
  "pulls/2170",
  "issues/1591",
  "issues/1591/sub_issues?per_page=100",
  "issues?per_page=1",
  "pulls?state=all&base=dev&per_page=100",
  "collaborators/NachtTheFerret/permission",
  "git/matching-refs/heads/dev",
  "pulls/2170/reviews",
  "commits/dev/status",
  "issues/1591/events",
  "pulls/2170",
])
  await show(`${r}/${path}`);
const response = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers,
  body: JSON.stringify({
    query: `{ repository(owner: "neithly-com", name: "neithly-studio") { i1591: issue(number: 1591) { subIssues(first: 100) { totalCount nodes { number state stateReason closedAt } } } } }`,
  }),
});
const result = (await response.json()) as any;
const sub = result.data?.repository.i1591.subIssues;
console.log(JSON.stringify(result.errors), sub?.totalCount, JSON.stringify(sub?.nodes.slice(0, 5)));
