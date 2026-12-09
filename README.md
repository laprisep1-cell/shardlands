# Shardlands

A small **online multiplayer pixel-art action RPG** you play in the browser. Everyone connected shares one world: you fight the same monsters together, each player gets their own loot like in Diablo III, and you manage it in a Diablo II–style grid inventory.

All art is drawn in code: 8-bit sprites for characters and monsters, plus a separate pixel icon for every weapon and gear family. Icons are recolored for each material tier, and every legendary has its own colors.

![Hunting near camp](docs/hunting.png)
![Grid inventory, stash and item comparison](docs/inventory.png)

## Features

- **Shared world, co-op PvE.** A Node.js server runs the world: monsters, their bullet patterns, damage, XP and loot. Players see each other, chat, and fight the same enemies. Everyone who hits a monster gets XP, gold and their own loot roll.
- **Zones from the outside in.** Beach (level 1–2), Lowlands (3–7), Midlands (8–14), Godlands (15–24), and the Hollow Throne, where a three-phase boss lives. Champion packs (blue names) are tougher and drop more loot.
- **3 classes, 9 weapon families.** Each family attacks differently:
  - Wizard: Staff (twin waving bolts), Wand (fast sparks), Orb (slow piercing spheres)
  - Archer: Bow (piercing arrows), Crossbow (slow, brutal bolts), Throwing Knives (spinning fans)
  - Knight: Sword (balanced slashes), Axe (slow piercing cleaves), Hammer (huge shockwaves)
- **Two skills per class.** Nova and Blink, Volley and Arrow Rain, Shield Bash and War Cry. The second skill unlocks at level 5.
- **Diablo-style items.**
  - Rarities: Normal, Magic, Rare and Legendary, with 10 random affixes such as damage, attack speed, life, crit, life on hit and XP.
  - 24 gear families across 8 slots: robe, leathers or plate; hood, circlet or helm; wraps, gauntlets or bracers; sandals, boots or greaves; sash, belt or girdle; charm, pendant or talisman; band, signet or gem ring. Each has its own implicit stats and icon.
  - Four material tiers per family. Legendaries carry a power, such as Starfall's triple shot, Windwalkers' speed or Bloodknot's lifesteal.
- **Grid inventory.**
  - Items take up 1×1 to 2×3 cells. Drag and drop with a placement preview (green = fits, yellow = swap, red = blocked).
  - Equipment doll with 9 slots: weapon, helm, armor, gloves, boots, belt, amulet and two rings.
  - Potions and crafting materials stack. Auto-sort, plus a separate 10×8 **stash** in camp.
  - Tooltips compare an item against what you're wearing (DPS, life, armor and so on).
  - Right-click to equip or drink, Shift + right-click to salvage, Ctrl + click to move to the stash. Drag an item onto the world to drop it for another player to pick up, which is how trading works.
- **Camp NPCs.** Pella sells potions and buys your loot. Borin salvages items into materials and reforges them, rerolling their stats. The stash chest keeps your items safe.
- **Parties (up to 4).** Click a hero or use `/invite name`. Party members nearby share XP and each get their own loot. You get party frames, `/p` party chat, `/w` whispers, and a teleport-to-member button.
- **Boss lairs.** Grukk the Warchief (Lowlands, level 8), the Elder Treant (Midlands, 15), the Lich of Ash (Godlands, 24) and the Hollow King (the throne, 28). Each has its own attack phases and summons, and gets more health when more heroes are nearby. Lairs are marked on the minimap.
- **Monsters by zone:** slimes and crabs, goblins and wolf packs, bats, ents, webspinners (their webs slow you) and bone mages, then watchers, blinking wraiths and rune golems. Monster level rises the deeper you go into each zone.
- **Sound and music.** Every sound effect is synthesized, and each weapon family has its own sound. There are two music tracks, a calm one and a boss track. The settings menu has toggles for music, sound effects and damage numbers, plus a volume slider.
- **Attributes.** You get 3 points per level to put into Might, Agility, Vitality or Spirit (C). Borin can reset them for gold.
- **Third skills at level 12 (R).** Meteor (Wizard), Explosive Arrow (Archer), Whirlwind (Knight).
- **Gems and sockets.** Weapons, chest armor, helms and amulets can roll up to 3 sockets. There are 6 gem types: ruby (damage), sapphire (mana), emerald (crit), topaz (life), amethyst (armor) and diamond (magic find). Each comes in 3 tiers. Drag a gem onto gear to socket it. At the smith you can combine 3 gems into the next tier or unsocket them for gold.
- **Set items (green).** There are three 4-piece sets: Warden's Oak, Stormcaller's Regalia and Shadowstep. Wearing 2 or 4 pieces of one set gives bonuses. Tooltips show which pieces you're wearing.
- **Magic find and gold find** affixes boost the quality of drops and the gold you get.
- **Champion modifiers.** Champion packs roll Fast, Vampiric, Armored, Explosive (bullet nova on death), Frozen (slowing shots) or Multishot.
- **Treasure goblins.** They're rare, they run from you, and they escape after 30 seconds. Catch one for a pile of loot and gems.
- **Shrines.** 12 shrines are spread across the map: Power, Haste, Fortune, Wisdom and Protection. Each gives a 60-second buff to you and party members nearby.
- **Shard Meteor events.** A meteor crashes near the heroes every few minutes. Defend it through 3 waves, and everyone who helped gets a loot cache.
- **Bounties (B).** You always have 3 bounties: kill monster types, champions, a zone boss, or clear a meteor. Each pays gold, XP and a loot cache. Rerolling one costs 50 gold.
- **Waypoints.** 5 waypoint stones, one in camp and one in each deeper area. Walk past one to unlock it, then press E at any stone to travel.
- **Gambling.** Pella sells mystery items for any slot, with better odds than normal drops.
- **Hall of Heroes.** A top-10 leaderboard in the Players window.
- **New monsters:** tusked boars that charge, harpies and fire imps.
- **Shard Rifts.** The Rift Obelisk in camp opens a timed dungeon in a sealed crystal arena. Slay monsters to fill the bar, then defeat a Rift Guardian, which is one of the four bosses scaled to the tier. Clear it within 5 minutes to unlock the next tier. Monster level, health and loot all climb with the tier. Your party comes with you, and four rifts can run at once.
- **Paragon levels.** Past level 30, XP keeps filling Paragon levels, and each one gives +1 attribute point.
- **Pets.** Pella sells a Shard Cat, Lantern Owl and Pet Slime. Your pet follows you and picks up potions, gems and materials. Each pet reaches further than the last.
- **Socket punching.** Borin adds sockets to weapons (up to 2), chest armor (3), helms (1) and amulets (1) for Hollow Ember and gold.
- **Achievements and titles.** There are 16 achievements, including boss kills, rift tiers, goblins, meteors, gambling, jewelcrafting and Paragon. Each one unlocks a title you can wear under your name, plus 250 gold.
- **Quests.** Elder Maren in camp gives a 16-quest story that runs through every zone, every boss and the rifts. Pella and Borin give side quests. Objectives include slaying monsters, collecting quest items they drop, defeating bosses, finding waypoints, and using shrines, meteors, gambling, salvage and sockets. NPCs show **!** when they have a quest for you and **?** when one is ready to hand in. There's a tracker on the left and a quest log (L).
- **Features unlock through the story.** You start with combat, inventory, potions, chat and parties. Then quests open up, in order: the stash and attribute points, the blacksmith, waypoint travel, bounties, mystery items, pets and Shard Rifts. Heroes made before quests existed keep every feature.
- **Tutorials.** One-time tips appear at the right moments: first loot, low health, level-ups, champions, goblins, bosses, shrines, meteors, rifts, death, and each feature unlock. They're queued so they never stack. Turn them off or replay them in Settings.
- **Draggable windows.** Drag any window by its title bar. Positions are remembered. Double-click a title bar, or use Settings, to reset.
- **Saved heroes.** Characters are saved on the server and tied to a secret token stored in your browser. Death is softcore: you lose 10% of your gold and respawn at camp.

## Run it locally

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
npm start
```

Open http://localhost:8080. To play together on your network, have friends open `http://YOUR-PC-IP:8080`.

`npm run dev` restarts the server when files change. `npm test` runs a headless two-player test (joining, chat, combat, XP, loot, inventory, saving) and a mechanics test (attributes, skills, gems, sets, gambling, shrines, waypoints, champions, treasure goblins, bounties, meteor events, leaderboard).

## Play it

- **GitHub Pages:** https://laprisep1-cell.github.io/shardlands/ connects to the online realm on Render. If that server can't be reached, it falls back to a solo realm that runs entirely in your browser.
- **Server:** https://shardlands-15ts.onrender.com. Render's free plan sleeps when nobody is playing, so the first visit can take up to a minute to wake it.

## Put it online

The game is a single Node process that serves the page and the WebSocket, so most Node hosts work as-is.

- **Render (free):** New → Blueprint → pick this repo. It uses `render.yaml`. Then put the server's `wss://…/ws` address in `public/js/config.js` so the GitHub Pages build connects to it.
- **GitHub Pages:** every push to `main` runs `.github/workflows/pages.yml`, which builds `dist/` (`npm run build:pages`) and publishes it to the `gh-pages` branch.
- **Railway / Fly.io / a VPS:** run `npm install` and `npm start`. The server listens on `$PORT` (default 8080).

Heroes are saved to `data/players.json`. On hosts that wipe the disk on every deploy, like Render's free tier, heroes survive anyway: the server sends each browser a copy of its hero signed with `HERO_SECRET`, and a hero the server no longer has gets restored from that copy on the next login. Edited copies are rejected because only the server knows the secret. `render.yaml` generates the secret once and keeps it. You can also point `DATA_FILE` at a persistent disk.

## Controls

| Action | Keyboard / mouse | Touch |
|---|---|---|
| Move | WASD / arrows | left thumb |
| Aim, attack | mouse, hold left button (F toggles auto-attack) | right thumb |
| Skill 1 / Skill 2 | right-click or Space / Q | skill buttons |
| Potions | 1 / 2 | potion buttons |
| Skill 3 (level 12) | R | skill button |
| Inventory, character, quests, bounties, players & party, settings, help | Tab, C, L, B, P, O, H | buttons |
| Pick up loot, talk to NPCs, travel at a waypoint | E, or click them | tap |
| Chat | Enter | — |

## How it's built

```
shared/   world.js     deterministic map from a seed (server and client build the same map)
          content.js   classes, weapon and gear families, monsters, affixes, legendaries, stat math
server/   index.js     static files + WebSocket server + 20 Hz tick loop
          game.js      world simulation, combat, monsters, loot, inventory and NPC actions
          loot.js      item generation (rarity, affixes, legendaries, stacks)
          inventory.js grid placement, stacking, sorting
          store.js     JSON save file
public/   index.html, style.css
          js/main.js   networking, movement prediction, rendering, input
          js/ui.js     HUD, windows, drag-and-drop inventory, tooltips, forge, menus
          js/art.js    sprites and procedural item icons
test/     smoke.mjs    multiplayer smoke test
```

**Network model.** Clients predict their own movement and send positions 20 times a second; the server rejects impossible moves. The server runs every monster and every player projectile, and it decides all hits on monsters, plus XP and loot. Monster bullets are announced once and simulated on every client, and each client reports when one hits its own hero. This keeps dodging tight, but it also means a modified client could ignore hits. That's fine for playing with friends; a public server would need server-side hit checks.

## Adding content

- New weapon family: add an entry to `WEAPONS` in `shared/content.js`, a projectile case in `primaryShots`, and an icon recipe in `public/js/art.js`.
- New gear family: add it under its slot in `GEAR`, then add an icon recipe.
- New monster: add it to `MONSTERS` and `SPAWNS`, plus an 8×8 sprite in `ART`.

## License

MIT
