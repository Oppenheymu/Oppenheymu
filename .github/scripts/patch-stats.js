// 汇总个人 + 组织公开仓库的 star/fork，并覆盖写入 3D 贡献图 SVG
const fs = require("fs");
const path = require("path");

const token = process.env.GITHUB_TOKEN;
const user = process.env.USERNAME;
const orgs = (process.env.ORGS || "").split(",").map((s) => s.trim()).filter(Boolean);
const dir = process.argv[2] || "profile-3d-contrib";

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

async function sumOwner(kind, login) {
  const field = kind === "user" ? "user" : "organization";
  const aff = kind === "user" ? ", ownerAffiliations: OWNER" : "";
  const q = `query($login:String!,$after:String){ ${field}(login:$login){ repositories(first:100, after:$after, privacy:PUBLIC, isFork:false${aff}){ pageInfo{hasNextPage endCursor} nodes{ stargazerCount forkCount } } } }`;
  let stars = 0, forks = 0, after = null;
  for (;;) {
    const data = await gql(q, { login, after });
    const repos = data[field].repositories;
    for (const n of repos.nodes) { stars += n.stargazerCount; forks += n.forkCount; }
    if (!repos.pageInfo.hasNextPage) break;
    after = repos.pageInfo.endCursor;
  }
  return { stars, forks };
}

(async () => {
  let stars = 0, forks = 0;
  const parts = [["user", user], ...orgs.map((o) => ["org", o])];
  for (const [kind, login] of parts) {
    const r = await sumOwner(kind, login);
    console.log(`${login}: stars=${r.stars} forks=${r.forks}`);
    stars += r.stars; forks += r.forks;
  }
  console.log(`TOTAL stars=${stars} forks=${forks}`);

  // 星标/分叉文本形如 >15<title>15</title></text>，依次出现：先 star 后 fork
  const re = /(>)(\d+)(<title>)\2(<\/title><\/text>)/g;
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".svg"))) {
    const p = path.join(dir, f);
    const svg = fs.readFileSync(p, "utf8");
    const vals = [stars, forks];
    let i = 0;
    const out = svg.replace(re, (m, a, _n, t, c) => {
      if (i >= 2) return m;
      const v = vals[i++];
      return `${a}${v}${t}${v}${c}`;
    });
    if (i !== 2) throw new Error(`${f}: 期望替换 2 处，实际 ${i} 处`);
    fs.writeFileSync(p, out);
    console.log(`patched ${f}`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
