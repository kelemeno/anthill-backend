// Checks of the small demo (src/smallDemo.ts), in-process on a throwaway data
// dir seeded like a fresh one: it is built on the first start, with every
// step of its story taken; it has 15 people, Eli climbed above Ben, Omar left
// and Pia joined; it takes no new members; its history replays from the first
// person; a restart neither builds it again nor changes it; and nobody can
// start a community at its address.
//
//   npx tsx scripts/smallDemoChecks.ts

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";

process.env.RP_ID = "localhost";
process.env.ORIGINS = "http://localhost:5173";
delete process.env.SEED;
delete process.env.SESSION_SECRET;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.INVITE_ONLY;
delete process.env.COMMONS_FOUNDER;

const ok = (name: string) => console.log(`ok: ${name}`);

type Node = { id: string; name: string; sentTreeVote: string; recTreeVotes: string[]; currentRep: string };

async function main() {
  const { offchainServer } = await import("../src/offchainApi");
  const { SMALL_DEMO, SMALL_DEMO_IDS } = await import("../src/smallDemo");
  const dir = mkdtempSync(join(tmpdir(), "small-demo-"));
  process.env.DATA_DIR = dir;
  const logged: string[] = [];
  const log = console.log;
  console.log = (...a: unknown[]) => logged.push(a.join(" "));

  const boot = async () => {
    const app = new Hono();
    const { start } = offchainServer(app, () => {});
    await start();
    return app;
  };
  try {
    let app = await boot();
    console.log = log;
    const built = logged.find((l) => l.startsWith("Built the small demo"));
    assert.equal(built, "Built the small demo ", `every step taken: ${built}`);
    ok("built on the first start, every step taken");

    const graph = async () => {
      const res = await app.request(`/c/${SMALL_DEMO.id}/graph`);
      assert.equal(res.status, 200);
      return (await res.json()) as { randomLeaf?: string; rootId: string; nodes: Record<string, Node>; community: { joinPolicy: string; name: string } };
    };
    const g = await graph();
    const people = Object.values(g.nodes).filter((n) => n.name !== "");
    assert.equal(people.length, 15, "15 people");
    const byName = (name: string) => people.find((p) => p.name === name);
    assert.equal(g.nodes[g.rootId].name, "Ada");
    assert.equal(byName("Ben")?.sentTreeVote, SMALL_DEMO_IDS.Eli, "Ben is under Eli");
    assert.equal(byName("Eli")?.sentTreeVote, SMALL_DEMO_IDS.Ada, "Eli is under Ada");
    assert.equal(byName("Omar"), undefined, "Omar left");
    assert.equal(byName("Pia")?.sentTreeVote, SMALL_DEMO_IDS.Gus, "Pia is under Gus");
    assert.equal(g.community.joinPolicy, "closed");
    ok("15 people, Eli climbed above Ben, Omar left, Pia took his spot, closed");

    // more endorsements (playMoreEndorsements): a few each, some across the tree
    type Voted = Node & { sentDagVotes: { id: string }[] };
    const voted = people as Voted[];
    const line = (p: Voted) => {
      const up = new Set<string>();
      for (let at = g.nodes[p.sentTreeVote]; at && at.name !== ""; at = g.nodes[at.sentTreeVote]) up.add(at.id);
      return up;
    };
    const total = voted.reduce((n, p) => n + p.sentDagVotes.length, 0);
    const across = voted.reduce((n, p) => n + p.sentDagVotes.filter((v) => !line(p).has(v.id)).length, 0);
    assert.ok(total / voted.length >= 2, `a few endorsements each (${total} for ${voted.length})`);
    assert.ok(across >= 5, `some across the tree (${across})`);
    ok(`${total} endorsements, ${across} of them across the tree`);

    const history = (await (await app.request(`/c/${SMALL_DEMO.id}/history`)).json()) as {
      steps: { nodes: { name: string }[] }[];
    };
    assert.ok(history.steps.length > 30, `a story to replay (${history.steps.length} steps)`);
    assert.equal(history.steps[0].nodes.filter((n) => n.name !== "").length, 1, "it starts from one person");
    ok(`its history replays from the first person (${history.steps.length} steps)`);

    const lines = readFileSync(join(dir, "log.jsonl"), "utf8").split("\n").length;
    logged.length = 0;
    console.log = (...a: unknown[]) => logged.push(a.join(" "));
    app = await boot();
    console.log = log;
    assert.equal(logged.some((l) => l.startsWith("Built the small demo")), false, "not built twice");
    assert.equal(readFileSync(join(dir, "log.jsonl"), "utf8").split("\n").length, lines, "nothing new logged");
    const same = ({ randomLeaf: _a, ...rest }: Record<string, unknown>) => rest;
    assert.deepEqual(same(await graph()), same(g));
    ok("a restart doesn't build it again or change it");

    const { Communities } = await import("../src/offchain");
    const { Store } = await import("../src/store");
    const communities = new Communities(new Store(dir));
    await communities.load(async () => {});
    assert.throws(
      () => communities.create({ id: "0xabc", name: "Someone" }, { id: SMALL_DEMO.id, name: "Mine", visibility: "public", joinPolicy: "open" }),
      /address/,
    );
    ok("nobody can start a community at its address");
  } finally {
    console.log = log;
    rmSync(dir, { recursive: true, force: true });
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
