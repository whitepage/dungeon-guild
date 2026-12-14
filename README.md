# Dungeon Guild for Orca

**English** · [한국어](README.ko.md)

![Dungeon Guild](docs/screenshot-1.png)

Your Orca bots and agents become pixel RPG heroes: while they work, they fight orcs, skeletons and slimes.
It reads agent status the same way as [Office Tycoon for Orca](https://github.com/palulabs/orca-tycoon), through `orca worktree ps --json`.

## Who does what

- **Bots are guild masters (♛)**: each bot leads an expedition, and the agents in the workspaces it created are its party. Agents in ordinary repositories are grouped into a party named after the repository.
- **Classes** come from the hero's name: knight (sword and shield), mage (fireball), archer (arrows), rogue (fast combos) and cleric (pillar of light). Knights and rogues run up to the monster, strike in person and walk back, in raids too.
- **The monster depends on the tool in use**: Edit/Write → orc, Bash → skeleton, Read/Grep → slime, Web → bat, Task → goblin.
- **Alliance**: when two or more heroes are working at the same time, whatever their party, they merge into one alliance at the top and fight a double-size boss. Bots watching their party stand behind as commanders with banners.
- **Handoff allies**: when an agent picked up work handed off from another session (`From: ORCA_SESSION_ID:… (handoff)`), the other side joins the alliance as support while one of them fights, and a dashed line links them overhead. The link is remembered for 24 hours after it was last seen.
- **Subagents are familiars**: they float beside their hero and shoot sparks.

| State | On screen |
| --- | --- |
| working | Fighting monsters: damage numbers, gold and XP per kill, level ups |
| monitoring | Looking left and right, on guard |
| waiting | The monster freezes, a yellow `?` floats overhead and the card border blinks |
| blocked | Knocked down by the skeleton king, with a red `!` |
| done | Opens a treasure chest and shows CLEAR! (30 s), then rests by a campfire at night |
| idle / asleep | Dozing by the campfire, or asleep in a dark camp |

The panel speaks English and Korean: it follows Orca's UI language, and the **한국어 / EN** button in the header switches it (remembered per panel).

Click a card to see its details and an **Open in Orca** button. Kills, gold and XP are kept in the panel's localStorage.

## Shop

Click a card to open the **shop** under its details. Each hero spends the gold it has earned on its own upgrades.

| Item | Max | Effect | First price |
| --- | --- | --- | --- |
| ⚔ Weapon | 5 | +1 damage per level | 15G |
| 👢 Swift boots | 3 | +15% attack speed per level | 25G |
| 🍀 Lucky charm | 4 | +6% critical chance per level | 20G |
| 💰 Gold pouch | 3 | +1 gold per kill per level | 30G |

Each level costs 1.8× the one before. Gear works in solo fights and in alliance boss fights.

Gear also shows on screen:

- **Weapon**: the metal changes with each tier (steel → mithril → emerald → gold → arcane), and fireballs, arrows, pillars of light and slashes take the same color. From tier 3 sparkles circle the hand; at tier 5 the weapon grows longer.
- **Boots**: change color, grow wings at the heels from level 2, and the wings flap at level 3.
- **Charm**: a green pendant on the chest; from level 3 a clover glint circles the hero.
- **Pouch**: a gold bag on the belt; at level 3 it spills a coin now and then.
- After 8 or more upgrades the hero stands on a golden glow, brighter when everything is maxed.
- Cards and alliance chips list gear levels, like `⚔+2 👢1`.

## Development

```sh
orca plugin validate .
orca plugin dev load .            # then run again with the printed --approve
orca plugin open local.dungeon-guild --panel guild
```

To watch the animation without Orca, serve `src/` with any static server and open `panel.html?demo`.

Every sprite is drawn as string pixels in `src/sprites.js`, so there are no asset files and no network requests.

## License

[MIT](LICENSE). The way the worker reads agents through the Orca CLI follows [Office Tycoon for Orca](https://github.com/palulabs/orca-tycoon) (MIT).
Dungeon Guild for Orca is a community plugin and is not affiliated with Orca or Stably.
