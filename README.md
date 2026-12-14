# Ashen Banner — Tactics of the Hollow Vale

[![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/competitions/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/huix4559-del/turn-based-tactics-game/rank.svg)](https://make.fun/competitions/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/huix4559-del/turn-based-tactics-game/reward.svg)](https://make.fun/competitions/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

An original turn-based tactics game in the browser: four heroes, two maps, and a
raider chief behind keep walls. No build step, no network, no external assets —
every sprite is drawn in code and every sound is synthesized with WebAudio.

![Mid-battle: Wren the archer selected, movement and weapon range shown, damage forecast open](screenshots/1-cover.jpg)

## The campaign

- **Map 1 — Ember Ford.** Raiders hold the far bank of a river. Cross the bridge,
  use the pinewood for cover, and break six raiders, a war wolf and a hexer.
- **Map 2 — The Hollow Keep.** Chief Gorvath waits behind walls that block line
  of sight. Flank through the gaps; heroes carry their wounds over (resting
  restores 40% HP between maps).

Win both maps for a campaign rank (S/A/B/C) based on turns taken, heroes
standing and remaining HP. Lose all four heroes and the banner falls.
Three difficulties: Story, Normal, Hard.

## Your squad

| Hero | Role | Ability (cooldown) |
| --- | --- | --- |
| **Bram**, Knight | Armoured anchor, range 1 | **Shield Slam** — damage + stun (3) |
| **Wren**, Archer | Range 2–3, high crit | **Pinning Volley** — range 2–4, pins −2 move (3) |
| **Sable**, Pyromancer | Glass cannon | **Ember Burst** — 3×3 area fire (3) |
| **Mira**, Lantern Cleric | Healer, smites at range 2 | **Mend** — heal 13 HP (2) |

Enemies — raiders, crossbowmen, a hulking brute, a hexer who burns clustered
heroes, and a fast war wolf — hunt wounded and back-line targets, prefer cover,
and weigh counterattack damage before committing.

## Terrain matters

- **Pinewood** — slow to cross, +2 defence, attackers suffer −15% hit.
- **High hill** — +1 defence, +10% hit, and +1 range for bows and spells.
- **Village** — +2 defence and restores 3 HP at the start of your turn.
- **River / keep wall** — impassable; walls also block line of sight.

Every attack shows a **forecast** first: damage, hit %, crit %, whether it is
lethal, and what the counterattack would do. The turn-order strip at the top
shows every unit fastest-first, dimming as they act.

## Controls

- **Mouse** — click a hero (blue = movement, red = weapon range), click a tile
  to move, click a foe to attack. Buttons for ability, Wait, Undo, End Turn.
- **Keyboard** — arrows/WASD move the cursor, Enter/Space confirm, Tab cycles
  heroes, 1–4 select a hero, F ability, E end turn, Esc cancel/undo, M mute.

## Run it

Serve the `game/` folder with any static server, or from this repo:

```sh
node serve.ts        # then open http://localhost:8080
```

Deterministic scenes for screenshots and testing:
`?shot=cover|title|ability|victory&seed=1`, and `?seed=N` fixes the dice.
`window.__game()` returns a live state snapshot for playtesting.

## Layout

- `game/index.html` — page shell; `game/src/` holds `data.js` (maps, classes,
  terrain), `engine.js` (movement ranges, forecasts, enemy AI), `render.js`
  (all canvas art and UI), `audio.js` (synthesized sound), `main.js` (turn
  flow, input, combat resolution).
- `main.ts` — hands the entry in: validates the screenshots, copies `game/`
  and `screenshots/` to the output and writes the dossier.
- `screenshots/` — four real renders of the game (cover first).

MIT licensed. All names, art, maps and sounds are original.
