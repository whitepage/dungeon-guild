# Dungeon Guild for Orca

**English** · [한국어](README.ko.md)

![Dungeon Guild](docs/screenshot-1.png)

Your Orca bots and agents become pixel RPG heroes: while they work, they fight orcs, skeletons and slimes.
The fight follows the real work: every tool call is an attack, and the lines an agent writes are its force.

Works on macOS, Windows and Linux.

## Who does what

- **Bots are guild masters (♛)**: each bot leads an expedition, and the agents in the workspaces it created are its party. Agents in ordinary repositories are grouped into a party named after the repository.
- **Classes** are handed out as each agent or bot opens, picking whichever class the guild has fewest of, so five heroes are one of each: knight (sword and shield), mage (fireball), archer (arrows), rogue (fast combos) and cleric (pillar of light). A hero keeps its class. Knights and rogues run up to the monster once and keep striking it in person.
- **The monster depends on the work at hand**: see [Monsters](#monsters).
- **Alliance**: when two or more heroes are working at the same time, whatever their party, they merge into one alliance at the top and fight a double-size boss. The whole alliance attacks on one beat: blades fall and arrows fly together. Bots watching their party stand behind as commanders with banners.
- **Handoff allies**: when an agent picked up work handed off from another session (`From: ORCA_SESSION_ID:… (handoff)`), the other side joins the alliance as support while one of them fights, and a dashed line links them overhead. The link is remembered for 24 hours after it was last seen.
- **Subagents are familiars**: they float beside their hero and shoot sparks.

| State | On screen |
| --- | --- |
| working | Fighting monsters: damage numbers, gold and XP per kill, level ups |
| monitoring | Looking left and right, on guard |
| waiting | The monster freezes, a yellow `?` floats overhead and the card border blinks |
| blocked | Knocked down by the skeleton king, with a red `!` |
| done | Opens a treasure chest and shows CLEAR! (30 s), then rests by a campfire at night |
| idle | Dozing by the campfire |
| asleep | Checks into the **inn** at the bottom of the panel and sleeps in a bed |

The panel speaks English and Korean: it follows Orca's UI language, and the **한국어 / EN** button in the header switches it (remembered per panel).

Click a card to see its details and an **Open in Orca** button. Kills, gold and XP are kept in the panel's localStorage.

## Real work, real damage

- **One tool call, one attack.** A busy agent strikes fast; while it thinks or waits on a long command, its hero stands ready in front of the monster. In an alliance any member's call sets off an attack by everyone together. The panel looks every 3 seconds, so calls shorter than that, or the same call twice in a row, can be missed.
- **Changed lines add damage.** Lines written since the last attack go into the next one: 10 lines +4, 100 lines +7, 1,000 lines +10.
- **Uncommitted work grows the monster.** From 150 lines an elite with a red glow appears, from 500 a giant, sometimes a dragon.
- **A commit opens a treasure chest**: 10G, plus up to 40G for the size of the change. Pulls, checkouts and amends do not count.

Git numbers come from the worktree folder on this machine and are read-only; nothing leaves your computer. Agents on SSH targets, and folders without git, fight by tool calls alone. Heroes that share a folder share its lines.

## Monsters

| Work | Monster |
| --- | --- |
| Editing code | Orc |
| Writing a new file | Golem |
| Editing docs (`.md`, `.txt`…) | Mushroom |
| Editing config (`.json`, `.yaml`…) | Beetle |
| Running tests, lint, type checks | Mimic |
| Building, installing | Treant |
| `git`, `gh` | Wolf |
| Other shell commands | Skeleton |
| Reading files | Slime |
| Searching | Spider |
| Web | Bat |
| MCP tools | Watcher |
| Subagents | Goblin |
| Thinking, anything else | Ghost |
| 500+ uncommitted lines | Dragon, or a giant of any kind |

## Shop

Click a card to open the **shop** under its details. Each hero spends the gold it has earned on its own upgrades.

| Item | Max | Effect | First price |
| --- | --- | --- | --- |
| ⚔ Weapon | 5 | +1 damage per level | 15G |
| 🪖 Helmet | 4 | +6% critical chance per level | 20G |
| 🛡 Armor | 4 | +20% XP per level, and blocks 20% of monster hits per level | 25G |
| 💰 Gold pouch | 3 | +1 gold per kill per level | 30G |

Each level costs 1.8× the one before. Gear works in solo fights and in alliance boss fights.

Gear also shows on screen:

- **Weapon**: the metal changes with each tier (steel → mithril → emerald → gold → arcane), and fireballs, arrows, pillars of light and slashes take the same color. The shape changes too: the knight's guard widens, the blade broadens and the shield gains a cross and a gold rim; the mage's staff forks, its orb becomes a crystal with floating shards; the archer's bow recurves and grows feathered limbs, with more arrows in the quiver; the rogue's dagger lengthens and a second one appears in the off hand; the cleric's mace grows flanges, a spike and a sun disk. From tier 3 sparkles circle the hand; at tier 5 the weapon grows longer.
- **Helmet**: a leather cap with a brim and ear flap, an iron dome with a riveted band and nose guard, a closed steel great helm with an eye slit and a red plume, then a gold helm with curling horns and a gem.
- **Armor**: leather with a chest strap and buckle, chain mail with a mail sleeve and fringe, steel plate with big round shoulder guards and a gauntlet, then gold plate with spiked shoulders, thigh plates and a gem. The class colour stays on the centre stripe.
- **Pouch**: a gold bag on the belt; at level 3 it spills a coin now and then.
- After 8 or more upgrades the hero stands on a golden glow, brighter when everything is maxed.
- Cards and alliance chips list gear levels, like `⚔+2 🪖1`. Boots and the lucky charm left the shop; anyone who bought them got the gold back.

## Growth and records

- **Today**: each hero's detail shows how long it worked today, the lines it changed, its commits, what it slew and how often it waited for you.
- **Class promotion** at level 10: knight → paladin (halo), mage → archmage (rune circle), archer → ranger (hawk on the shoulder), rogue → assassin (shadow), cleric → high priest (wings of light). Promoted heroes show a ★ before the class.
- **Titles** from the record, shown next to the name: Rookie, *monster* slayer, Alliance champion, Veteran, Boss hunter, Collector, Dragon-seer, Legend.
- **Rare drops**: monsters sometimes leave a rare item (4%, bosses 20%), each kind of monster its own, and very rarely a dragon scale from any of them. RARE! shows when one drops.

## Guild hall

A town above the inn, built with the gold of every hero together (paid by the richest first). Open **Build · Bestiary** under it:

| Building | Effect per level (max 3) |
| --- | --- |
| 🔨 Forge | shop prices -10% |
| 🎯 Training yard | XP +10% |
| 🏦 Vault | +1 gold per kill |
| 🛏 Inn | a cosier inn: fireplace, rug and painting, chandelier and quilts |

Each building grows on screen and raises a flag at level 3. The same panel shows the guild's **bestiary** (monsters stay silhouettes until someone slays one) and its rare finds.

## Seasons

Snow in winter, petals in spring, fireflies in summer and falling leaves in autumn, over every scene. From Dec 20 to Jan 2 heroes wear holiday hats and lights go up in the inn and the town. The season button in the header turns the effects off.

## Development

```sh
orca plugin validate .
orca plugin dev load .            # then run again with the printed --approve
orca plugin open local.dungeon-guild --panel guild
```

Tests: `node --experimental-strip-types --test src/worker.test.ts` (Node 22 or later).

To watch the animation without Orca, serve `src/` with any static server and open `panel.html?demo`.

Every sprite is drawn as string pixels in `src/sprites.js`, so there are no asset files and no network requests.

## License

[MIT](LICENSE). The way the worker reads agents through the Orca CLI follows [Office Tycoon for Orca](https://github.com/palulabs/orca-tycoon) (MIT).
Dungeon Guild for Orca is a community plugin and is not affiliated with Orca or Stably.
