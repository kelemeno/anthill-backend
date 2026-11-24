// The small demo: a tree of 15 people, small enough to see whole on one
// screen, for showing someone how Anthill works (the big demo, the original
// tree of 65, stays as it is). Unlike the big one it has no seed: it is built
// once, on startup, by actions like anyone's, so its replay ("Watch it grow")
// tells the whole story from the first person:
//   1. Ada starts the tree, and everyone else joins by invite, level by
//      level, each under the person who invited them (joining endorses them);
//   2. the people at the bottom also endorse the person above their parent;
//   3. Eli's part of the tree backs Eli: Eli's children endorse only Eli,
//      Dev's children endorse Eli too, and Eli stops endorsing Ben, until Eli
//      has more reputation than Ben and they swap places (a climb);
//   4. Omar leaves, and Pia joins in the spot he left.
// Its people have no accounts (nobody can sign in as them) and the community
// has no founder. It starts out invite-only, since a founderless tree can't be
// started in a closed community, and is closed once built: like the big demo,
// it takes no new members.

import { ActionError, type OffchainTree } from "./offchain";
import type { CommunityInfo } from "./store";

export const SMALL_DEMO = {
  id: "mini-demo",
  name: "Anthill Mini Demo",
  description:
    "A tree of 15 people, small enough to see whole: watch it grow, then look around as anyone to see where their reputation comes from.",
  visibility: "public",
  joinPolicy: "invite",
  createdBy: "",
} as const satisfies Omit<CommunityInfo, "createdAt">;
// marks that it has been built
export const SMALL_DEMO_BUILT = "mini-demo-1";

// ids nobody can have: a real account's is a hash, and the big demo's
// scripted people are 0x…a1, 0x…a2
const person = (n: number) => `0x00000000000000000000000000000000000d${n.toString(16).padStart(4, "0")}`;

// name, and who invites them (the person they join under)
const PEOPLE: [string, string | undefined][] = [
  ["Ada", undefined],
  ["Ben", "Ada"],
  ["Cleo", "Ada"],
  ["Dev", "Ben"],
  ["Eli", "Ben"],
  ["Fay", "Cleo"],
  ["Gus", "Cleo"],
  ["Hana", "Dev"],
  ["Ivo", "Dev"],
  ["Jo", "Eli"],
  ["Kai", "Eli"],
  ["Lea", "Fay"],
  ["Max", "Fay"],
  ["Noor", "Gus"],
  ["Omar", "Gus"],
];
const NEWCOMER = "Pia";

export const SMALL_DEMO_IDS: Record<string, string> = Object.fromEntries(
  [...PEOPLE.map(([name]) => name), NEWCOMER].map((name, i) => [name, person(i + 1)]),
);

type Body = { fn: string; args?: Record<string, string> };

// Plays the story in `tree` (empty, loaded, and thrown away afterwards: the
// actions are in the log). `invite(under)` makes an admin invite to join
// under someone. Returns the steps that didn't happen (none, unless the
// rules changed under it), so the caller can say so.
export function playSmallDemo(tree: OffchainTree, invite: (under: string) => string): string[] {
  const id = SMALL_DEMO_IDS;
  const missed: string[] = [];
  const act = (name: string, body: Body) => {
    try {
      tree.execute(id[name], body);
    } catch (err) {
      if (!(err instanceof ActionError)) throw err;
      missed.push(`${name} ${body.fn}${body.args?.recipient ? ` ${nameOf(body.args.recipient)}` : ""}: ${err.message}`);
    }
  };
  const nameOf = (who: string) => Object.keys(id).find((n) => id[n] === who) ?? who;
  const endorse = (name: string, whom: string) => act(name, { fn: "addDagVote", args: { recipient: id[whom], weight: "1" } });
  const withdraw = (name: string, whom: string) => act(name, { fn: "removeDagVote", args: { recipient: id[whom] } });

  // 1. the tree grows
  for (const [name, under] of PEOPLE) {
    if (under === undefined) act(name, { fn: "joinTreeAsRoot", args: { name } });
    else act(name, { fn: "joinTree", args: { name, invite: invite(id[under]) } });
  }
  // 2. endorsing further up
  for (const [name, under] of PEOPLE) {
    const above = under && PEOPLE.find(([n]) => n === under)?.[1];
    if (above && !["Jo", "Kai"].includes(name)) endorse(name, above);
  }
  // 3. Eli's climb
  endorse("Hana", "Eli");
  endorse("Ivo", "Eli");
  withdraw("Eli", "Ben");
  act("Eli", { fn: "switchPositionWithParent" });
  // 4. someone leaves, someone new takes the spot
  act("Omar", { fn: "leaveTree" });
  act(NEWCOMER, { fn: "joinTree", args: { name: NEWCOMER, invite: invite(id.Gus) } });
  endorse(NEWCOMER, "Cleo");
  return missed;
}
