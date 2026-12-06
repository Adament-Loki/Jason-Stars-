# Battle Screen, Auto-Combat Engine and Battle Plans: Implementation Spec

Status: draft v1.2 (2026-12-04, updated for t60u movement, t61u/t62u/t64u board and rounds, starbase plans, and exploit removal). Target repo: `Adament-Loki/Jason-Stars-`. Committed path: `docs/specs/battle-screen-spec.md`.
Companion spec: `docs/specs/ship-designer-spec.md` (ship designer and balance sandbox). This spec only touches it at the **design-stats** and **sandbox** hooks (sections 6 and 14).

Conventions in this document:
- **[Stars!]** means the rule is taken from Stars! (v2.6/2.7 behaviour as documented). The source is given in brackets.
- **[Ours]** means an adaptation or new rule for this game.
- **[Invented]** marks a number or rule I made up. Each one is a balance placeholder, lives in config, and is listed in Appendix C.
- **[Uncertain]** means the sources disagree or are thin.
- "S-units" are squares on the Stars! 10x10 board. "B-units" are squares on our 20x20 board.

---

## 0. Sources

| Tag | Source |
|---|---|
| M15 | Stars! manual ("Playing Stars!", 1998), ch. 15 *The Basics of Combat*: battle plans, targets, tactics, VCR, Battle Report. |
| M23 | Stars! manual ch. 23 *The Guts of Combat*: board, round phases, armour/shields, weapon classes, jammers/computers, dampener, capacitors, repair. |
| GBE | James McGuigan, *Guts of the Battle Engine* (2002). Mirrors: starsfaq.com/battleengine.htm and wiki.starsautohost.org/wiki/Guts_of_the_Battle_Engine. The wiki returns HTTP 403 to automated fetches, so the full text was read from the copy quoted verbatim at the top of craig-stars `cs/battle.go`. |
| CS | craig-stars (github.com/sirgwain/craig-stars), an open-source Stars! clone, commit `943ffae` (2026-11-18): `cs/battle.go`, `battlemovement.go`, `battleweapon.go`, `battletoken.go`, `battlerecord.go`, `rules.go`, `shipdesign.go`, frontend `frontend/src/lib/components/game/battle/*`. Reference implementation for formulas the help text leaves vague. |
| SSG | *Official Stars! Strategy Guide* ch. 5 and 8 (battle speed, initiative, beam/torpedo doctrine). |
| FAQ | rec.games.computer.stars FAQ and Stars! Advanced FAQ (token cap, 1/512 armour storage, attractiveness, chaff). |
| REPO | `Jason-Stars-` `main@7015a62`, plus branch `cursor/add-scale42-tech-tree-6caf` (PR #11) / `cursor/tech-tree-by-type-76b2`: `tech-tree/scale42/**`, `engine/src/research/fitting.ts`, `engine/src/rng.ts`, `engine/test/purity.test.ts`, `web/src/styles.css`. |

---

## 1. Goals and non-goals

### Goals
1. **Auto-combat engine.** A pure, deterministic, seeded TypeScript module in `engine/` takes a `BattleSetup` (2 or more sides, fleets, tokens, designs, plans, relations, optional planet/starbase, seed) and returns a `BattleRecord`: the starting state, round-by-round events, and the result. It never imports I/O, clock or `Math.random` (the existing `engine/test/purity.test.ts` enforces this).
2. **Stars! parity by default.** Board phases, movement schedule, initiative order, targeting/attractiveness, beam dropoff, torpedo accuracy, shields-then-armour, sappers, gatlings, range-0, capital missiles, starbase +1 range, disengage and multi-party hostility all work as in Stars!, with the deliberate changes listed in §3.4 (20×20 board, 22 rounds, 4-square speed cap, starbase plans, documented exploits removed). A 10×10 / 16-round parity preset remains for golden tests.
3. **20×20 board.** Twice Stars! in each dimension. Default `scale.range = 1` and `scale.movement = 1` (Jason t62u: weapon ranges and movement stay in Stars! squares). Max battle speed is 4 squares (16 mq, t61u). Battles last 22 rounds (t64u). Starting positions and contact timing are in §4.
4. **Battle Screen (viewer).** A Stars!-styled "VCR" that replays a `BattleRecord`: grid, tokens, play/pause/step/round scrubber/speed, token detail, damage log, summary report. Centred, max-width, generous spacing, never edge-to-edge.
5. **Battle plans.** Full Stars! plan parity, plus a data-driven JSON plan schema with the improvements in §10.
6. **Sandbox hook.** The ship designer's balance sandbox can run quick battles (one seed or many) between saved designs and open any result in the viewer (§14).

### Non-goals (this feature)
- Fleet movement between stars, interception, patrol and waypoints. The galaxy has no fleets yet (`main` holds the universe, race wizard and research only). Turn integration is phase P8, once fleets exist.
- Minefields, mine sweeping, bombing, ground combat, mass-driver packets, stargates.
- Tech gain from battle (a hook only; §8.6). Between-turn repair. The ship designer UI itself (companion spec). Accounts and networking.
- Cloak and detection inside battle. Stars! targets cloaked fleets like any other (M15); cloak does not change weapon accuracy. We keep that. If a later feature shows cloak % (or uses it for detection), use the designer default in `docs/specs/ship-designer-spec.md` §4.7: Stars! cloak units with the piecewise diminishing-returns curve, **capped at 90%** (Jason t60u). Do not sum cloak percentages.

---

## 2. Where it lives (repo fit)

The stack follows `main`: npm workspaces, TypeScript, Node 22, `tsx --test`, React 19 + Vite 7, dark theme variables in `web/src/styles.css`. The server is the system of record and the browser draws what the server returns (README). CI runs `npm ci && npm test && npm run typecheck && npm run build`.

| Package | New files |
|---|---|
| `contracts` | `src/battle.ts` (types), `schema/battle-setup.schema.json`, `battle-plan.schema.json`, `battle-record.schema.json`, `battle-config.schema.json` |
| `engine` | `src/battle/`: `index.ts`, `config.ts`, `seed.ts`, `setup.ts` (tokens, cap), `start-positions.ts`, `design-stats.ts` (adapter, §6), `hostility.ts`, `movement.ts`, `move-ai.ts`, `targeting.ts`, `weapons.ts`, `damage.ts`, `plans.ts`, `conditions.ts`, `record.ts`, `simulate.ts`. Export `@jason-stars/engine/battle`. |
| engine data | `battle.config.json` next to `tech-tree/scale42/research.config.json` (or `engine/src/battle/battle.config.json` if PR #11 has not merged) |
| `backend` | `src/battle-http.ts`, `src/battle-store.ts`, `test/battle-api.test.ts` |
| `web` | `src/battle/`: `BattleScreen.tsx`, `BattleBoard.tsx`, `TokenPanel.tsx`, `PlaybackBar.tsx`, `BattleLog.tsx`, `BattleSummary.tsx`, `PlanEditor.tsx`, `BattleLab.tsx`, `fold.ts`, `api.ts`, `battle.css` |

Rules:
- The web client must not import `@jason-stars/engine/battle`. The existing `backend/test/client-boundary.test.ts` pattern applies: the web gets types from `@jason-stars/contracts` and records from the API. Playback presents the record. It never re-simulates.
- Use the existing seeded RNG (`engine/src/rng.ts`, mulberry32). No new RNG library.
- Read hull and component data through the tech library from PR #11 (`engine/src/research/library.ts`, `TechPart`) when it is on `main`. Otherwise read `tech-tree/scale42/` JSON directly behind the same adapter interface (§6).

---

## 3. Stars! combat reference (what we copy)

### 3.1 When a battle happens [Stars! GBE, M15; CS `getBattleHostility`]
- Two or more players have fleets (or a fleet and a starbase) at the same location.
- At least one **armed** fleet has a plan whose primary target is not None and whose Attack Who covers another player present. **A starbase cannot start a battle**, but it fights once one starts.
- **Hostility** is the union of three things:
  1. *Orders*: A attacks B if any armed A fleet's Attack Who includes B. Enemies and Neutrals come from relations (§9.1).
  2. *Retaliation*: if A is hostile to B, then B is hostile to A.
  3. *Friend support*: a player with no hostility of its own inherits its friends' hostility (chained). If two of its friends fight each other, it stays out ("If both players are your friends, you can sit on the sidelines", M15). Support is one-sided.
- Players with no hostility either way are not on the board.
- Unarmed tokens always use Disengage and have no target, whatever their plan says (CS; M15 "default flight strategy").

### 3.2 Board, tokens, rounds [Stars! M23, GBE]
- 10x10 grid. Any number of tokens per square.
- **Token** (stack) = all ships of one design in one fleet. Splitting a fleet makes more tokens.
- **Token cap 256** per battle with a fair share: each player is guaranteed `floor(256 / players)` slots, and unused slots are shared. The highest fleet numbers are left out first (GBE, FAQ). CS removes the cap.
- Max **16 rounds** in Stars!. Each round runs targeting, then movement, then firing (M23). Ours default to **22** (§3.4, §4); the parity preset keeps 16.
- Distance is **Chebyshev** (`max(|dx|,|dy|)`, so diagonals count 1) (CS `getDistanceAway`).

### 3.3 Formulas [Stars!]

**Battle speed** in quarter-squares ("mq") [SSG ch. 8; CS `getBattleSpeed`]
```
mq = idealWarp(travel engine) - 2            # warp 6 -> 4 mq (1 square), warp 10 -> 8 mq (2 squares)
   + sum(movementBonus)                      # maneuvering jet +1 mq, overthruster +2 mq, MFP +1 mq
   + (WM ? 2 : 0)                            # War Monger +0.5 square
   - floor(floor(mass / 70) / numEngines)    # mass includes the ship's cargo share
mq = clamp(mq, 2, 10)                        # 0.5 .. 2.5 squares/round
if fleet dumped cargo and ship has cargo capacity: mq = max(2, mq - 1)      # CS only [Uncertain]
mq = clamp(mq - maxReduceMovement on the whole board, 2, 10)               # Energy Dampener, not additive [M23]
```
This is the Stars! / craig-stars reference. **Our implementation** does not re-derive it in the battle package: `computeDesignSpec` already applies the kernel (designer spec §4.8.1) and writes `DesignSpec.movementMq` / `movementMqFull`. The battle engine reads that value, then applies only the cargo-dump penalty, the Energy Dampener, and the board-scale multiplier (§5).

**Moves per round** [GBE table]

| speed | 0.75 | 1 | 1.25 | 1.5 | 1.75 | 2 | 2.25 | 2.5 |
|---|---|---|---|---|---|---|---|---|
| rounds 1-4 (repeats) | 1110 | 1111 | 2111 | 2121 | 2212 | 2222 | 3222 | 3232 |

**Movement order** [M23, GBE; CS `buildMovementOrder`]:
- Tokens step one square at a time in impulses. Tokens with 3 moves this round step first, then those with 2 or more, then all with at least 1.
- Within an impulse, heavier tokens move first. Mass is randomly varied each round by ±15% (M23; CS uses ±14%), so near-equal tokens can swap order.
- Starbases never move.

**Initiative** = `DesignSpec.initiative` (hull + Σ `initiativeBonus` on computers and the maneuver engine, designer §4.8) + the firing weapon's `initiative`, capped at 63 (CS).
- Every weapon **slot** on the board fires in descending initiative.
- Equal initiative is broken by a random order that is rolled once and stays fixed for the battle (GBE).

**Volley**: one shot per slot per token, `power x weaponsInSlot x shipsInToken` (GBE, M23).

**Beams** [M23; CS `getBeamDamageAtDistance`]
```
dmg = round(power x count x qty x beamBonus x (1 - 0.10 x dist / range) x deflectorFactor)
beamBonus = min(cap, prod(1 + capacitor_i))      # capacitor 10%, flux 20%; cap 2.5 (SSG) vs 2.55 (CS rules.go) [Uncertain]
deflectorFactor = prod(1 - 0.10)                 # beam deflector, 10% each
```
- Beams hit the token's **shield pool** first (shields stack across the token). Armour is hit only after the whole pool is gone.
- If the target dies, leftover damage carries to the next target in range, up to the number of ships in the attacking token (M23).
- **Gatling** (`hitsAllTargets`): full power to every enemy token in range, with no dropoff.
- **Sapper** (`damageShieldsOnly`): shields only, initiative 14. It skips targets with no shields.
- **Range 0**: same square only. It only catches heavier targets, because lighter ships move last and step out (SSG).
- Starbase weapons get **+1 range** (hull `rangeBonus`). Dropoff uses the base range (CS).

**Torpedoes and missiles** [M23; CS `getAccuracy`, `fireTorpedo`]
```
jam  = min(0.95, 1 - prod(1 - jammer_i)) x (starbase ? 0.75 : 1)
comp = 1 - prod(1 - computer_i)                  # computers reduce INaccuracy
acc  = base x (1 - (jam - comp))           if jam >= comp
acc  = base + (1 - base) x (comp - jam)    otherwise
acc  = clamp(acc, 0.01, 1)
```
- Each torpedo rolls a hit separately. Above 200 torpedoes, CS uses the expected value; we do the same (config).
- **Hit**: half the damage goes to shields (as much as the pool has left), and the rest goes to armour.
- **Miss**: 1/8 of the damage goes to shields only.
- **One torpedo kills at most one ship.** Overkill on a single-ship token carries to other tokens in the same square (M23).
- **Capital missile**: double damage against a token whose shield pool is 0.

**Armour and kills** [M23, GBE; CS `getBattleArmorDamage`]
- Armour damage from one volley removes `floor(damage / armourPerShipRemaining)` whole ships, damaged ships first. The remainder is spread evenly over the survivors.
- Damage is shown as "C@P%": C ships damaged, P% each.
- Stars! stores armour damage in 1/512ths rounded up (CS: 1/500). Many weak slots can exploit this (FAQ calls it a cheat).

**Attractiveness** [GBE; CS `getAttractiveness`]
- Attractiveness is `value / defence` per weapon class, with `value = (boranium + resources) x qty` (capped at 100000).
- Defence by weapon type:
  - beams: armour + shields, scaled by deflectors
  - sappers: shields
  - torpedoes: expected shots after accuracy, splash and capital doubling
- It updates as the token takes damage. It ignores one-missile-one-kill, which is why chaff works.

**Targeting** [M15, GBE; CS `findTargets`]
- Each firing slot picks the most attractive **primary** class token in range. If there is none, it picks the most attractive secondary.
- Classes not listed are **never shot**, even if they are shooting.
- Movement AI chases the most attractive primary anywhere on the board. Weapons "fire in passing" at whatever is in range (M15).

**Tactics** (movement AI) [M15, GBE]

| Tactic | Behaviour |
|---|---|
| Disengage | Move out of enemy weapon range. Leaves after **7 squares** of movement are accumulated (3-14 rounds). |
| Disengage if challenged | Maximize Damage until the token takes armour damage, then Disengage. |
| Minimize damage to self | Get out of enemy range, then reach for the best target without moving toward enemies. [Uncertain: GBE "not 100% sure"] |
| Maximize net damage | Get all weapons in range, then maximise done/taken. Beams close to 0. |
| Maximize damage ratio | As net damage, but only the longest-range weapon counts (stands off). **Default.** |
| Maximize damage | Get all weapons in range, ignore damage taken, and beams close to 0. |

A token with no primary or secondary target left, or that cannot do damage (for example sappers when nobody has shields), switches to Disengage (M15).

**Target classes** (M15): None/Disengage, Any, Starbase, Armed Ships, Bombers/Freighters, Unarmed Ships, Fuel Transports, Freighters. Starbases use primary Armed Ships and secondary Any (M15; CS uses Any/Any).

**Attack Who** (M15): Nobody, Enemies, Enemies & Neutrals, Everyone, or a specific player.

**Plans** (M15):
- Up to **14** named plans. "Default" cannot be renamed or deleted but can be edited.
- Fields: Primary, Secondary, Tactic, Attack Who, Dump Cargo.
- A plan is chosen per **fleet** and applies to every token in it, regardless of waypoint task. Patrol only attacks Enemies.

**End** [GBE]: after 16 rounds (ours: `rounds.max`, default 22), or when one player is left, or when the remaining players have no hostility.

**After battle** [GBE, CS, M23]
- Salvage = 1/3 of the mineral cost of destroyed ships, deposited on the planet if the battle was over one.
- Destroyed ships' cargo share is lost. Survivors may gain tech.
- Shields are full at the start of every battle. Regenerating Shields regenerate each round from round 2 (CS).

**Known Stars! bug**: the movement AI ignores the starbase +1 range, so ships "retreat" to distance 7 and still get shot (GBE).

### 3.4 Deliberate deviations [Ours]

| # | Stars! | Ours (default) | Config key |
|---|---|---|---|
| D1 | 10x10 | 20x20 | `board.width/height` |
| D2 | 10×10; ranges and moves in S-units, cap 2½ squares, 16 rounds | 20×20; `scale.range = 1`, `scale.movement = 1` (ranges and movement *not* doubled, t62u); speed cap 4 squares / 16 mq (t61u); 22 rounds (t64u). Starts use the scaled Stars! anchors (gap 15); see §4. | `board.*`, `scale.*`, `rounds.max`, designer `movement.max` |
| D3 | armour damage in 1/512ths, rounded up (the 0.2 % exploit) | exact fractional damage, floored at battle end. Q4 resolved: the exploit is removed (§3.5). | `exploits.armorPrecision`: `"exact"` or `512` |
| D4 | movement AI ignores the starbase +1 range bonus | the AI includes it. Q5 resolved (§3.5). | `exploits.respectStarbaseRangeBonus` |
| D5 | 14 plans | 32 per player | `plans.maxPerPlayer` |
| D6 | the plan is per fleet | per fleet, plus per-token overrides (§10.2) | n/a |
| D7 | 256-token cap | 256 with fair share | `tokens.max` |
| D8 | ±15% mass variance | ±15% | `movement.massVariance` |
| D9 | all ships use travel-engine battle speed | a fitted maneuver engine supplies `idealSpeed` (designer §4.8.1); empty maneuver slots still use travel engines, with no extra cap. Battle reads `DesignSpec.movementMq` and then scales it (§5) | `scale.movement`; dump/dampener in `speed.*` |
| D10 | Stars! RS (+40% shields, 10% regen) | Jason's RS from `engine/src/race/data.ts`: shields +50%, regen 15% per round from round 2, armour -50% | `race.RegeneratingShields.*` |
| D11 | token cap drops highest fleet numbers first | armed / higher-cost tokens are kept first, so a chaff overflow cannot park capitals off the board (§3.5, §9.4) | `exploits.tokenAdmission` |
| D12 | starbases use a fixed Armed/Any + Max Damage plan | starbases have their own plan; a same-owner fleet at the location supplies the plan instead (§10.6). Q12 resolved. | `starbase.adoptOwnerFleetPlan` |

Race effects that reach battle come from `engine/src/race/data.ts`:
- WM: "ships move faster in combat", meaning +2 mq, already included in `DesignSpec.movementMq` (`raceModifiers.movementBonusMq`). The battle engine must not add it again.
- RegeneratingShields: as D10.
- NoCapitalShipMissiles: "Beam weapons do +20% damage", folded into `beamBonus`.
- AdvancedCapitalShips: cruiser, battleship and dreadnought hulls get +25% armour.
- WM weapon cost -25% only affects cost and attractiveness.

---

### 3.5 Stars! exploits removed [Ours, Jason t61u]

Jason: "Remove stars exploits." The default engine closes the documented combat bugs and abuses below. Each fix is a config flag under `exploits.*`, **on (fixed) by default**. The **parity preset** (`battle.config.parity.json`) turns them back to Stars! behaviour so the §15.2 goldens can still be checked against the manual and GBE.

Only items with a cited source are listed. Community "features" that most players treat as legitimate tactics are called out separately and are not banned by default.

| # | Exploit / bug | How it worked | Our fix (default) | Parity preset | Sources |
|---|---|---|---|---|---|
| E1 | 1/512 armour rounding (the "0.2 %" trick) | Stars! stores token armour damage in 1/512ths of total armour and rounds each hit up, so every connecting shot does at least ~0.2 % even if the raw damage is a fraction of a point. Many 1-ship tokens with weak multi-slot torpedoes can chip a capital stack to death. Widely treated as a cheat if done on purpose. | Exact fractional armour damage, floored to whole points only at battle end. A hit can do less than 0.2 %. Q4 resolved. | `exploits.armorPrecision: 512` | GBE; FAQ; CS uses 1/500 |
| E2 | Starbase range AI bug | The movement AI ignores the starbase +1 weapon range, so ships "leave range" at distance 7 against a range-6 (effective 7) base and keep being shot. | The AI uses effective range including the bonus. Q5 resolved. | `exploits.respectStarbaseRangeBonus: false` | GBE (McGuigan) |
| E3 | 256-token overflow dodge | The battle admits at most 256 tokens, dropping the highest fleet numbers first, with a fair per-player share. A player can pre-split cheap chaff into hundreds of fleets so their capitals fall outside the cap and never fight. Widely treated as cheating unless the host pre-allows it. | Fair share is unchanged (`tokens.max` 256), but **admission order is armed tokens first, then descending total cost (resources + all minerals) × quantity, then lower fleetNum, then id**. Chaff overflows off the board, not the battleships. | `exploits.tokenAdmission: "fleetNumber"` (Stars!) | GBE; rgcs FAQ; stars-tactics-research §6.5 |
| E4 | Beam-deflector integer rounding | `0.9^n` applied with integer rounding can come out slightly *better* than the nominal factor, especially at 12+ deflectors. | Exact multiplicative float, `Π (1 − 0.10)`, rounded once when the volley is applied. | `exploits.deflectorIntegerRounding: true` | rgcs FAQ ("slightly better than this, especially at 12+") |
| E5 | Capacitor overflow past the stated cap | SSG caps stacked capacitors at ×2.5 (10 standard caps). craig-stars uses 2.55, which lets a rounding path sneak over 2.5. | Cap at `beamBonusCap` from the designer config (default 2.55 to match CS parts math; set 2.5 if you want the SSG figure). No extra integer rounding in the stack. | cap 2.55, same as default (this one is a cap, not a bug we re-enable) | SSG ch. 8; CS `rules.go` |
| E6 | Zero-armour / already-dead math | A token at 0 remaining armour, or a 0-armour oddity, can divide by zero or absorb a volley without dying and keep soaking fire. [Partly uncertain: GBE assumes armour ≥ 1.] | Treat remaining armour per ship as `max(1, …)` for kill division; a token with 0 quantity is already gone and is not a target. | off (use the safe math in both modes) | prudence; GBE kill math |
| E7 | Expected-value torpedo shortcut | craig-stars, for volleys of more than 200 torpedoes, uses `floor(count × accuracy)` instead of rolling each shot, which can bias hits vs a true binomial. This is a CS shortcut, not a documented Stars! rule. | Always roll per torpedo (the seed keeps it deterministic). `torpedo.expectedValueAbove` default is `0` (always roll). | `torpedo.expectedValueAbove: 200` (CS) | CS `battle.go` only |

**Chaff / cheap decoy screens — tactic, not a default ban.** Attractiveness is ` (boranium + resources) / defence` and **does not** include the one-torpedo-one-kill rule, so cheap fragile ships draw missile fire and soak it 1:1 (Lathrop; GBE; FAQ). Most players treat ordinary decoy screens as legitimate; some house rules ban them. We do **not** change attractiveness by default. Players can already counter with beam/gatling designs and with fire modes `spread` / `biggestThreat` / `focus` (§10.3). Optional toggle `exploits.accountForTorpedoKillCap` (default **false**) divides torpedo attractiveness by the implied 1:1 soak, which makes chaff less magnetic. Leave it off unless a game host wants a no-chaff rule.

**Not combat exploits** (out of scope here; do not "fix" them in the battle engine):

- N/S standard-mine immunity and E/W speed-bump immunity, SS waypoint-1 pop-load, UR/CE scrap resource generation, false public scores, overgating (FAQ; stars-tactics-research §11). These belong to mines, movement and the turn engine.
- Energy Dampener lasting after the carrier dies, one-torpedo-one-kill, leftover beam overflow into the same square, gatling-hits-all, capital-missile doubling, jammer caps (95 % / starbase ×0.75), sticky initiative ties, and mass-variance move order are **documented Stars! rules**, not bugs.

**Recommendations for the ship-designer spec** (noted only; not edited beyond the 16 mq cap):

- Miniaturization can make Fuel-Mizer / QJ5 X-ray frigates so cheap they drop off the attractiveness radar or become infinite chaff (Lathrop). Worth a sandbox warning when a design's cost is under `plans.screenCostFraction` of a typical warship, not a hard ban.
- Deleting a design to vanish ships with no salvage is already handled in the designer (t60u: confirm and destroy, no scrap).
- There is no separate "combat cloak" accuracy exploit. Cloak follows designer §4.7 (units curve, 90 % cap) and does not change battle accuracy (M15).

## 4. The 20×20 board and its knock-on effects

The board is 20×20 (D1). Jason's answers, in order:

- t61u: keep Stars! movement, but raise the speed cap to **4 squares** (not 2½), and (at the time) double weapon ranges.
- t62u: **do not double weapon ranges.** `scale.range = 1`, `scale.movement = 1`.
- t64u: battles last **22 rounds**, not 16. The parity preset keeps 16.

So the default is a bigger field with the same weapon ranges and the same movement cost per square, a higher speed cap, and a longer clock.

| Knob | Default (20×20 game) | Parity preset (Stars! goldens) |
|---|---|---|
| `board.width` × `height` | 20 × 20 | 10 × 10 |
| `scale.range` | 1 | 1 |
| `scale.movement` | 1 | 1 |
| `scale.pointBlankRange` | **0** (range-0 = same square, as Stars!) | 0 |
| Starbase range bonus | **+1** square, as Stars! (dropoff still uses the base range) | +1 |
| Speed cap | **16 mq / 4 squares** (`movement.max` in the designer, `speed.maxMq` here; they must match) | 10 mq / 2½ squares |
| `rounds.max` | **22** | 16 |
| Disengage | **7** squares of accumulated movement (`ceil(7 × scale.movement)`), as Stars! | 7 |

The previous draft's option B (double ranges and movement) and the t61u "double range, Stars! movement" hybrid are withdrawn as defaults. They remain reachable in the Battle Lab's what-if panel for experiments, but they are not shipped on.

### 4.1 Contact timing and starting positions (Q2 resolved)

**Q2 is resolved:** 20×20, ranges ×1, movement ×1, cap 4 squares, 22 rounds. Starts stay on the scaled Stars! anchors unless battles would fizzle; with 22 rounds they do not, for typical fleets, so **the anchors do not move.**

Stars! 2-player anchors are (1,4) and (8,5), Chebyshev **7**. Ours scale that table with `x' = x ≤ 4 ? 2x : 2x+1`, so 2 players start at **(2,8)** and **(17,11)**, Chebyshev **15**. The same gap of 15 holds for the 3- and 4-player formations (every pair).

First fire is after that round's movement, when distance ≤ weapon range, assuming both sides close (Maximize Damage / Ratio). Accumulated steps follow the GBE / craig-stars moves table (and its natural extension up to 4 squares, §4.2).

| Each side's speed | Weapon range | First-fire round on this board (gap 15, 22 rounds) | Rounds of fire left | Stars! analogue (gap 7, 16 rounds) |
|---|---|---|---|---|
| 1 + 1 | 6 (torpedo) | 5 | 17 | 1 |
| 1 + 1 | 3 (typical beam) | 6 | 16 | 2 |
| 1 + 1 | 1 | 7 | 15 | 3 |
| 1 + 1 | 0 (same square) | 8 | 14 | 4 |
| 0.75 + 0.75 | 6 | 6 | 16 | ~2 |
| 0.75 + 0.75 | 3 | 8 | 14 | ~3 |
| 2 + 2 | 6 or 3 | 3 | 19 | 1–2 |
| 4 + 4 (new cap) | 6 | 2 | 20 | n/a (Stars! capped at 2½) |
| 1 vs starbase (range 7, missiles + bonus) | 7 | 8 | 14 | 1 (often already in range) |
| 1 vs starbase (range 4, beam + bonus) | 4 | 11 | 11 | ~4 |
| 0.75 vs starbase range 3+1=4 | 4 | 16 | 6 | ~6 |
| 0.5 vs starbase range 4 | 4 | 21 | 1 | ~11 |
| 0.5 vs starbase range 3 | 3 | **23 — would miss a 22-round clock** | 0 | ~12 |

**Why we do not move the starts.** A typical war fleet (speed 0.75–2.5, beams 1–3 or torps 4–6) is in range by round 3–8 and then has **14–19 rounds of fire**, which is as much or more shooting time than Stars! (gap 7, 16-round clock, first beam contact around round 2, then ~14 rounds of fire). Lengthening the clock to 22 more than covers the doubled gap for those fleets. Moving everyone inward would shrink the extra positioning room the 20×20 board is for.

**The one edge case that still fizzles:** a minimum-speed (0.5, 2 mq) fleet attacking a short-range (range ≤ 3, or 4 with almost no time to shoot) starbase, if the fleet is the only thing closing. That needs a heavy mass penalty or a very slow engine; a Quick Jump 5 scout is already 0.75 and connects. We do **not** change default anchors for that case. `board.startGap` (optional, default 15) is reserved if Jason later wants tighter early contact; the Lab can trial it.

Disengage is still 7 accumulated squares, so a speed-4 ship can leave in two rounds. That is a real consequence of the higher cap, not a fizzle, and should be watched in the sandbox.

### 4.2 Movement schedule, range-0, and other knock-ons

- **Data stays in S-units.** Component `range` and designer `movementMq` are already in Stars! squares / mq. With default scales of 1, `rangeB = rangeS` and `qB = movementMq` after dump and dampener. (`hull.stats.battleSpeedBase` is unused; see designer §4.8.1.)
- **Range 0** is the same square: `scale.pointBlankRange = 0`. Q3 resolved.
- **Starbase range bonus** is +1, as Stars!. Dropoff uses the base range. The AI includes the bonus (E2).
- **Disengage:** 7 moves (`movement.disengageMovesS`, scaled by `scale.movement`).
- **Moves per round.** Authoritative for `scale.movement = 1` is the craig-stars `getMovesForRound(movementMq − 2, round0)` bit method, which matches the GBE table for 0.75–2½ and extends cleanly up to 4 squares (16 mq → 4,4,4,4). The closed form `ceil((r+1)×qB/4) − ceil(r×qB/4)` still disagrees at 1.75 (2221 vs GBE 2212) and is not used in parity mode.
- **Impulses:** one step at a time, tokens with the most moves left first, heavier first within an impulse. A 4-square ship has up to 4 impulses in a round.
- **Proximity heuristic:** CS divides out-of-range estimates by `distance + 10 − range`. Use `board.width` in place of 10.
- **Dampener / dump clamp:** `speed.minMq`..`speed.maxMq` (2..16), matching the designer.

### 4.3 Starting-position table

Each player gets an **anchor square** from the CS 1..16-player formation table, scaled with `x' = x ≤ 4 ? 2x : 2x+1`. This keeps mirror symmetry on 0..19.

| Players | Anchors (x,y) on 20×20 | Pairwise Chebyshev (2–4 players) |
|---|---|---|
| 2 | (2,8) (17,11) | 15 |
| 3 | (8,2) (17,17) (2,17) | 15 |
| 4 | (2,2) (17,17) (2,17) (17,2) | 15 |
| 5 | (8,2) (13,17) (2,8) (17,8) (4,17) | — |
| 6 | (2,8) (17,11) (4,17) (15,2) (13,17) (6,2) | — |
| 7 | (2,2) (2,11) (4,17) (13,17) (17,13) (17,4) (11,2) | — |
| 8 | (2,6) (2,13) (6,17) (13,17) (17,13) (17,6) (13,2) (6,2) | — |

- **9–16 players:** scale the remaining CS rows the same way, as data in `start-positions.ts`.
- **More than 16:** anchors go evenly on a ring of radius 8 around (9.5, 9.5), starting at 180° and going clockwise, rounded to the nearest square [Invented].
- **Anchor assignment:** participating players, sorted by number, take formation slots in order (CS; Stars! does not document its own order [Uncertain]). A later option `board.shuffleAnchors` can shuffle with the battle RNG.
- **Starbase:** the owner's anchor holds the starbase, and that player's fleets start there too.
- **Placement:** all of a player's tokens start on the anchor (parity with Stars!). Deployment zones (§10.7) are later.

---

## 5. Battle speed (from the designer; battle only scales it)

**Source of truth.** Battle movement is computed once, in `computeDesignSpec`, as `DesignSpec.movementMq` and `movementMqFull` (Stars! quarter-squares, clamped 2..`movement.max`, default **16** = 4 squares; Jason t61u). The formula, the choice of engine, and the worked examples live in the ship-designer spec **§4.8.1**. Jason settled this in t60u: *a fitted battle (maneuver) engine supplies the speed, minus mass; every other ship, including a capital with an empty maneuver slot, uses its travel engines.* There is **no** 1.0-square empty-slot cap, and `hull.stats.battleSpeedBase` is not used.

The battle engine **must not recompute or fork that kernel.** It must not call the deprecated `fitting.ts battleSpeed()` points model (clamp 1–8). It reads the designer's number, then applies only the modifiers that happen at battle time:

```
mqS = DesignSpec.movementMq                         # cargo empty
    | DesignSpec.movementMqFull                     # cargo at capacity
    | starsMq(..., mass = design.mass + cargoShare) # mid-load only: call the exported kernel
                                                    # from engine/src/design/spec.ts with the
                                                    # actual mass; do not copy the formula
if plan.dumpCargo and cargoCapacity > 0:
    mqS = DesignSpec.movementMq                     # now empty
    mqS = max(speed.minMq, mqS - speed.cargoDumpPenaltyMq)   # CS-only, default 1 [Uncertain, Q8]
mqS = clamp(mqS - boardDampener, speed.minMq, speed.maxMq)  # Energy Dampener, not additive
qB  = mqS × scale.movement                          # default ×1 (t62u); mq already in Stars! quarter-squares
```

Starbases arrive with `movementMq = 0` and never move. War Monger's +2 mq is already inside `movementMq` (`raceModifiers.movementBonusMq`); do not add it again. Initiative also comes from the designer (`DesignSpec.initiative` includes the maneuver engine's `initiativeBonus`); the battle engine only adds the firing weapon's initiative and applies the cap of 63.

**If `computeDesignSpec` is not on `main` yet,** the adapter may temporarily house a verbatim copy of the §4.8.1 `starsMq` kernel behind `// TODO(ship-designer): delete once computeDesignSpec lands`. It must match the designer examples below. It must not use the withdrawn rule `4×battleSpeedBase + bonus` or cap an empty maneuver slot at 4 mq.

**Designer examples** (WM off, no jets, mass per engine 70; default `scale.movement` = 1, so qB = mqS):

| Design | mqS (designer) | qB (default 20×20) |
|---|---|---|
| Scout, Quick Jump 5, mass 8, 1 travel engine | 3 (¾ square) | 3 |
| Battleship ~560 kT, 3 travel + Gravimetric (`idealSpeed` 10, or placeholder `6 + battleSpeedBonus 4`) | 6 (1½) | 6 |
| Same ship, Vector Thruster (`idealSpeed` 7) | 3 (¾) | 3 |
| Same ship, maneuver slot empty, travel `idealSpeed` 10, 3 engines | 6 (1½) — **not** capped at 4 mq | 6 |
| idealSpeed 10, two Overthrusters, WM +2, mass < 70 | 14 (3½) — above the old Stars! cap of 10 | 14 |

`maneuverIdealSpeed` is `part.stats.idealSpeed` if that number is > 0, otherwise the placeholder **`6 + battleSpeedBonus`** (Vector Thruster 7, Ion 8, Plasma 9, Gravimetric 10). An optional data PR can write `idealSpeed` onto those parts so the placeholder is unused.

---

## 6. Design-stats adapter (shared with the ship designer)

```ts
type BattleDesignStats = {
  designId: string; name: string; owner: number; hullId: string;
  hullType: string;              // Fighter, CapitalShip, Freighter, MultiPurposeFreighter, Bomber, FuelTransport, Starbase, OrbitalFort, ...
  isStarbase: boolean; sizeRank: number | null;
  mass: number; armor: number; shields: number;          // after race modifiers (ACS, RS)
  cost: { resources: number; ironium: number; boranium: number; germanium: number };
  initiative: number;            // from DesignSpec.initiative (hull + computers + maneuver engine); weapon init added per slot
  movementMq: number;            // from DesignSpec.movementMq / movementMqFull, before dump, dampener and scale
  torpedoJamming: number; torpedoBonus: number; beamBonus: number; beamDefense: number;
  rangeBonusS: number;           // starbases 1
  cargoCapacity: number; fuelCapacity: number;
  hasWeapons: boolean; hasBombs: boolean; reduceMovement: number;
  weaponSlots: { slotIndex: number; componentId: string; count: number; kind: "beam" | "torpedo";
                 power: number; rangeS: number; initiative: number; accuracy?: number;
                 gatling?: boolean; sapper?: boolean; capitalMissile?: boolean }[];
};
```
- **Source of truth.** The companion ship-designer spec defines `computeDesignSpec(design, registry, ctx, config): DesignSpec` in `engine/src/design/spec.ts`. It is pure and used by the designer, the sandbox, production and this battle engine. It exposes raw part ranges and `movementMq` / `movementMqFull`; the battle engine owns only the battle-time modifiers and the board-scale multiplier (§5). When that module is on `main`, `design-stats.ts` is a thin mapper from `DesignSpec` to `BattleDesignStats` and **must not recompute** movement, initiative, or the capacitor / jammer / deflector multipliers. Those caps (CS beam cap 2.55, jammer cap 0.95, starbase ×0.75) are owned by the designer config. Until then, `design-stats.ts` builds the minimum below from tech-library JSON, using a verbatim temporary copy of the §4.8.1 `starsMq` kernel, with `// TODO(ship-designer): replace with computeDesignSpec`.
- **Movement model.** Always the designer's default `"stars"` model (§4.8.1). The deprecated `movementModel: "legacy-points"` path (`fitting.ts battleSpeed()`, clamp 1–8) is sandbox A/B only and is never used in battle.
- Stacking rules (fallback adapter only, matching the designer spec §4.6):
  - capacitors multiply, capped at 2.55 (CS)
  - deflectors multiply
  - jammers and computers combine as `1 - prod(1 - x)`, jamming capped at 0.95, and starbases x0.75 (CS rules)
- Weapon slots fire in initiative order. Ties within one token go in hull slot order (JSON `slots[]` index). The FAQ battleship order ("Top 6, Bottom 6, Top 2, Bottom 2, rest") is just the BB slot list.
- Component stat names are those in scale42: `power`, `range`, `initiative`, `accuracy`, `gatling`/`hitsAllTargets`, `damageShieldsOnly`, `capitalShipMissile`, `shield`, `armor`, `torpedoJamming`, `torpedoBonus`, `initiativeBonus`, `beamBonus`, `beamDefense`, `movementBonus`, `reduceMovement`, `battleSpeedBonus`. Combined parts (e.g. Langston Shell, Mega Poly Shell, Multi-Function Pod) contribute every stat they carry.

---

## 7. Engine API and data contracts

```ts
// @jason-stars/engine/battle
export function runBattle(setup: BattleSetup, config?: BattleConfig): BattleRecord;
export function wouldFight(setup: BattleSetup, config?: BattleConfig): { fight: boolean; hostility: Record<number, number[]> };
export function simulateMany(setup: BattleSetup, seeds: number[], config?: BattleConfig): BattleSimSummary; // §14
export function validatePlan(plan: unknown, ctx: PlanContext): PlanMessage[];
```

**BattleSetup** (`battle-setup.schema.json`):
```json
{
  "schemaVersion": 1,
  "seed": 123456789,
  "location": { "kind": "planet", "planetId": "p-17", "name": "Altair" },
  "players": [
    { "num": 1, "name": "Jason", "race": { "prt": "WM", "lrts": ["RegeneratingShields"] }, "color": "#8eb6ff" },
    { "num": 2, "name": "AI-2",  "race": { "prt": "IL", "lrts": [] } }
  ],
  "relations": [ { "a": 1, "b": 2, "status": "enemy" } ],
  "designs": [ { "id": "d1-bb", "owner": 1, "name": "Hammer BB", "hullId": "battleship",
                 "slots": [ { "slotIndex": 0, "componentId": "trans-star-10", "count": 3 } ] } ],
  "fleets": [
    { "id": "f1", "owner": 1, "fleetNum": 1, "planId": "default",
      "cargo": { "ironium": 0, "boranium": 0, "germanium": 0, "colonists": 0 },
      "tokens": [ { "designId": "d1-bb", "quantity": 4, "quantityDamaged": 0, "damagePerShip": 0 } ] }
  ],
  "starbase": { "owner": 2, "designId": "d2-station" },
  "plans": [ { "owner": 1, "plan": { "id": "default", "...": "BattlePlan §11" } } ],
  "options": { "recordDecisions": false }
}
```
- `relations` default to `enemy` for unspecified pairs. Values are `enemy`, `neutral` and `friend`.
- **Seed**: the turn engine derives it with `hash32("${gameSeed}:${year}:${locationId}")`, using FNV-1a 32-bit in `seed.ts` [Invented]. The sandbox passes explicit seeds.
- **Canonical ordering before any RNG draw**: players by `num`; fleets by `(owner, fleetNum, id)`; tokens by `(fleet, designId)`. Never depend on the caller's array or object order.

**BattleRecord** (`battle-record.schema.json`). The viewer consumes it, and it is also the golden-test artefact.
```json
{
  "schemaVersion": 1, "engineVersion": "battle-1.0.0", "configHash": "set by backend",
  "seed": 123456789, "board": { "width": 20, "height": 20 }, "scale": { "range": 1, "movement": 1 }, "rounds": { "max": 22 },
  "players": [ { "num": 1, "name": "Jason", "anchor": [2, 8], "participant": true } ],
  "hostility": { "1": [2], "2": [1] },
  "tokens": [ { "id": 1, "player": 1, "fleetId": "f1", "designId": "d1-bb", "designName": "Hammer BB",
                "hullId": "battleship", "start": [2, 8], "quantity": 4, "quantityDamaged": 0, "damagePerShip": 0,
                "armorPerShip": 2900, "shieldPool": 1600, "initiative": 13, "movementQb": 6, "mass": 560,
                "isStarbase": false,
                "weapons": [ { "slot": 4, "componentId": "disruptor", "count": 6, "rangeB": 4, "initiative": 21 } ],
                "plan": { "tactic": "maximizeDamageRatio", "targets": [ { "class": "armed" }, { "class": "any" } ], "attackWho": "enemies" } } ],
  "rounds": [
    { "round": 1, "events": [
      { "seq": 1,  "type": "move", "token": 1, "from": [2, 8], "to": [3, 8] },
      { "seq": 9,  "type": "beam", "token": 1, "slot": 4, "target": 7, "from": [5, 9], "to": [8, 10], "distance": 3,
        "shieldDmg": 410, "armorDmg": 120, "killed": 0,
        "targetAfter": { "quantity": 6, "quantityDamaged": 6, "damagePct": 4.1, "shieldPool": 0 } },
      { "seq": 12, "type": "torpedo", "token": 3, "slot": 2, "target": 7, "fired": 24, "hits": 17, "misses": 7,
        "shieldDmg": 300, "armorDmg": 2210, "killed": 2, "targetAfter": { "quantity": 4, "quantityDamaged": 4, "damagePct": 31.0, "shieldPool": 0 } },
      { "seq": 15, "type": "destroyed", "token": 7 },
      { "seq": 16, "type": "tacticChange", "token": 5, "from": "disengageIfChallenged", "to": "disengage", "reason": "armorDamaged" },
      { "seq": 20, "type": "retreated", "token": 9 },
      { "seq": 21, "type": "shieldRegen", "token": 2, "amount": 80 }
    ] }
  ],
  "result": {
    "endReason": "roundLimit",
    "roundsFought": 6,
    "byPlayer": { "1": { "shipsStart": 10, "shipsLost": 2, "shipsRetreated": 0, "damageDealt": 8400, "damageTaken": 3100,
                         "resourcesLost": 450, "mineralsLost": { "ironium": 240, "boranium": 50, "germanium": 40 } } },
    "survivors": [ { "token": 1, "quantity": 4, "quantityDamaged": 2, "damagePerShip": 310 } ],
    "salvage": { "ironium": 120, "boranium": 30, "germanium": 25, "depositedOnPlanet": true },
    "cargoLost": { "1": { "ironium": 0, "boranium": 0, "germanium": 0, "colonists": 0 } },
    "techGainCandidates": [ { "player": 2, "fromDesigns": ["d1-bb"] } ]
  }
}
```
- `endReason` is one of `roundLimit`, `oneSideLeft` or `noHostility`.
- With `options.recordDecisions`, the engine also emits `{ "type": "decision", "token", "chosenTarget", "selectorIndex", "reason" }` events. They drive the viewer's "Why?" toggle.
- The record alone must be enough to render any phase. The viewer folds the events up to `seq`.

---

## 8. Resolution order (exact)

```
prepare
  1  canonical sort (§7); build hostility (§3.1, §9); drop non-participants
  2  build tokens; apply token cap with fair share (§9.4)
  3  per token: stats from DesignSpec (§6); cargo share; mass = design mass + cargo share;
     mqS from DesignSpec.movementMq / movementMqFull (or starsMq with actual mass);
     dump cargo if plan says so (record minerals dumped; then §5 dump penalty)
  4  board dampener = max(reduceMovement of any token at start)   # lasting, not additive
  5  resolve plans (§10.2); unarmed -> disengage / no targets; starbase -> fixed rules (§10.1)
  6  place tokens at anchors (§4.1)
  7  rng.shuffle(tokens) once -> sticky tie order
round r = 1..rounds.max
  8  if r > 1: regenerate shields (RS) on tokens whose pool > 0
  9  if no remaining token is hostile to another remaining token: end(noHostility)
 10  per token: movesThisRound (§4); movementMass = mass x (1 + U(-v, +v))
 11  impulse order (most moves left first; heavier first); for each step:
       if disengaging and movesMade >= disengageMoves: emit retreated; leave board
       else best step from move AI (§10.4) under the token's current resolved plan; emit move
 12  if no hostility: end(noHostility)
 13  slots = weapon slots of remaining tokens sorted by initiative desc, then sticky order, then slotIndex
     for each slot: stop if fewer than two mutually hostile players remain
                    targets = targeting(slot) (§10.3); fire (§3.3); apply damage; emit events
                    disengageIfChallenged token that took armour damage -> disengage
 14  evaluate retreat conditions and conditional rules (§10.5, §10.9) -> tactic/plan changes for next round
 15  if only one side remains: end(oneSideLeft)
finish
     floor fractional damage to whole points; salvage = salvage.fraction x mineral cost of destroyed ships
     + lost cargo minerals (deposited if over a planet); tech-gain candidates; per-player stats
```
Step 14 is ours. With parity-only plans it is a no-op.

### 8.6 Tech-gain hook
The record lists players with at least one survivor (or retreater), and the designs destroyed in their presence. The turn engine (P8) applies Stars! tech trading later.

---

## 9. Multi-party battles (3+ sides)

### 9.1 Relations and Attack Who
Until diplomacy exists, `BattleSetup.relations` is the input (default enemy).

| Attack Who | Attacks |
|---|---|
| nobody | nobody (plan has no targets) |
| enemies | relation = enemy |
| enemiesAndNeutrals | enemy or neutral |
| everyone | everyone but self, including friends |
| `{ players: [...] }` | exactly those players (improvement: a list, where Stars! allowed one) |

### 9.2 Hostility graph
- The graph is directed, built from orders, then retaliation, then friend support iterated to a fixed point over sorted player numbers (CS `addBattleSupport`).
- A token only targets players its owner is hostile to.

### 9.3 Board and ending
- Each participating player has its own anchor (§4.1). Allies are not merged onto one anchor (Stars! behaviour); co-deployment is a later option (§10.7).
- The battle continues while any remaining token is hostile to any other remaining token. In a three-way fight, two sides may keep fighting after the third is gone.
- Neutral bystanders (no hostility either way) are not placed. They appear in `players` with `"participant": false`.

### 9.4 Fair-share token cap
- `perPlayer = floor(tokens.max / participants)`. Each player keeps `min(own, perPlayer)`.
- Leftover slots go round-robin by player number to players still holding tokens.
- **Admission order (default, E3):** inside a player, keep **armed tokens first**, then descending total cost (resources + ironium + boranium + germanium) × quantity, then lower `fleetNum`, then `id`. This stops a chaff-split from pushing capitals off the board. Dropped tokens are listed in the record as `excluded`.
- Parity / Stars!: `exploits.tokenAdmission: "fleetNumber"` drops the highest fleet numbers first (GBE).

---

## 10. Battle plans and tactics

### 10.1 Stars! parity (MVP, must ship first)
- Per-player plan library, max `plans.maxPerPlayer` (32; Stars! had 14). Actions: create, copy, rename, edit, delete. "Default" can be edited but not renamed or deleted (M15).
- Fields at parity: primary target class, secondary target class, tactic (6), attack who, dump cargo.
- Each fleet has a `planId`, which defaults to `default`. Unarmed fleets behave as Disengage whatever the plan says.
- Starbases **have their own plan** (Q12, §10.6). They still never move. A built-in **Starbase** plan (Armed Ships, then Any, Maximize Damage, Enemies) is the default when the base is alone, matching M15's fixed Stars! behaviour.
- Built-in templates seeded for each new player. Default is from M15. The others are my reconstruction of the Stars! presets [Uncertain]:

| Name | Targets | Tactic | Attack who |
|---|---|---|---|
| Default | Armed Ships, then Any | Maximize Damage Ratio | Enemies |
| Kill Starbase | Starbase, then Armed Ships | Maximize Damage | Enemies |
| No Unarmed | Armed Ships, then None | Maximize Damage Ratio | Enemies |
| Sniper | Bombers/Freighters, then Fuel Transports | Maximize Damage Ratio | Enemies |
| Chicken | Armed Ships, then Any | Disengage if Challenged | Enemies |
| Run Away | None | Disengage | Nobody |
| Starbase | Armed Ships, then Any | Maximize Damage | Enemies |

### 10.2 Plan resolution model [Ours]
A **BattlePlan** (JSON, §11) is resolved per **token**:
```
resolved = plan(fleet.planId)
         + first matching plan.tokenOverrides[i].patch   (selector on this token's design / hull / weapons)
         + patches from active conditional rules (§10.9)  (later)
```
- `+` shallow-merges the fields listed in the patch.
- Every field has a Stars!-parity default, so a plan with only parity fields behaves exactly like Stars!.
- The resolved plan is stored per token in the record (`tokens[].plan`), and every later change is emitted as a `tacticChange` or `planChange` event.

### 10.3 Targeting (with improvements)
- **Ordered target list (MVP).** `targets: TargetSelector[]` (up to 8 [Invented]) replaces primary and secondary.
  - For each firing slot, the engine takes the first selector that has at least one hostile token in range that this weapon can damage.
  - Within that selector, `fireMode` picks the token.
  - A `{ "class": "none" }` entry ends the list. Parity is `[primary, secondary]`.
- Movement AI uses the same list: it heads for the best token of the first selector that matches anything on the board.
- **TargetSelector (MVP)** is an AND of optional fields:
  - `class`: any, starbase, armed, bombersFreighters, unarmed, fuelTransports, freighters (Stars! classes)
  - `hullType[]`, `hullId[]`, `designId[]`
  - `sizeRank {min,max}`: hull size 1 small to 5 capital (scale42 `sizeRank`)
  - `has[]`: beam, torpedo, capitalMissile, sapper, gatling, rangeZero, bomb, shields, noShields (pool currently 0), jammer, computer
  - `role[]`: derived roles only. These are `screen` (a cheap token whose ship cost is under 15% [Invented] of the average ship cost of its own side), `capital` (size rank 5), `escort` (armed, size rank 1-3), `bomber` and `freighter`.
  - `damaged`: true matches tokens below full armour
  - `player[]`
- **Fire mode (MVP)** chooses among the tokens matching the selected selector:
  - `attractiveness`: Stars! (default).
  - `focus`: prefer a token a fleet-mate already damaged this round (lowest token id first), if in range. This concentrates fire.
  - `finishWounded`: prefer the token with the lowest remaining armour+shields per ship that this volley can kill at least one ship of.
  - `spread`: prefer tokens not yet fired on this round. Good for gatlings and against chaff.
  - `biggestThreat`: prefer the token with the highest estimated damage output against our side (the move-AI estimate).
- **Per-slot rules (later).** `slotRules` let a weapon kind or component use its own targets and fire mode. Examples: sappers target `has: shields`; torpedoes and capital missiles target `noShields`; gatlings use `spread`.
- **Hold fire (later).** Ambush: no firing until round N or until fired on.

### 10.4 Movement AI (tactics and range stance)
- The six Stars! tactics behave as in §3.3. Scoring is ported from CS `battlemovement.go`:
  - Every square within `movesLeft` is scored with the tactic's damage score (`given` vs `taken`, using each enemy's best reply).
  - The token takes one step toward the best square.
  - Ties go toward the board centre for attackers, and toward the current square for disengaging tokens.
  - If nothing is reachable, it steps toward the nearest damageable enemy.
  - The proximity term uses the board size (§4), and the starbase bonus is respected (D4).
- **Range stance (MVP)**: `range: { stance, distance? }` overrides the tactic's "desired distance":
  - `auto`: the tactic decides (default).
  - `maxRange`: hold at the max range of own longest weapon. If a faster enemy closes, step back while the target stays in range (kiting).
  - `allWeapons`: close until every weapon is in range, scoring with the plan's own tactic.
  - `pointBlank`: close to 0 (or `pointBlankRange` for range-0 slots).
  - `hold`: don't move (picket or screen holding a square). Disengage still overrides it.
  - `exact`: keep Chebyshev distance `distance` (B-units) to the current movement target.
- **Avoid (later)**: `avoid: [{ match, extraSquares }]`. For example, stay out of starbase range until its shields are down.

### 10.5 Retreat conditions (MVP)
`retreat: { when: RetreatCondition[], mode: "any" | "all", scope: "token" | "fleet" }`
- It is evaluated at step 14. When it fires, the token (or every token in the fleet for `scope: fleet`) switches to Disengage from the next round. A `planChange` event with reason `retreat:<condition>` is recorded.
- Conditions:
  - `armorLostPct >= x`: armour lost as a % of the token's starting armour (quantity x per-ship).
  - `shipsLostPct >= x`
  - `shieldsDown`: the pool is 0 and the token started with shields.
  - `armorDamaged`: any armour damage. Disengage if Challenged is `tactic: maximizeDamage` + `retreat.when: [armorDamaged]`.
  - `outnumbered { ratio }`: hostile estimated volley damage within reach ≥ ratio x our side's. Default ratio 3 [Invented].
  - `round { gte }`
  - `designLost "<designId>"`: our flagship design is gone.
  - `alliesRetreating`: more than half of our side's remaining tokens are disengaging.

### 10.6 Starbase plans (MVP; Q12 resolved)

Jason t61u: *starbases should have their own plan unless a fleet is there, and then the starbase uses the fleet's tactics.*

**Resolution, in this order:**

1. Collect fleets at this location that will take part in the battle (§3.1) and whose owner is the starbase's owner. Allied fleets are **not** considered by default (`starbase.adoptAlliedFleetPlan: false`). An ally's "Disengage" or "bombers only" plan should not retarget your base's guns. If that flag is later turned on, allied (`friend`) fleets are used only when the owner has no fleet of their own here.
2. If that set is empty, the starbase uses **its own** `planId` (default `starbase`, the built-in template). The player assigns this on the starbase like a fleet plan.
3. If one or more same-owner fleets are present, the starbase **adopts** a fleet plan and does not use its own for this battle. Choose the fleet with the **highest present cost**, `Σ (resources + ironium + boranium + germanium) × quantity` over its tokens (cargo is ignored). Ties break by lower `fleetNum`, then lexicographic `id`. The record stores `starbase.adoptedFromFleetId` and a `planChange` reason `adoptedFleetPlan`.

**Movement is ignored.** Starbases never move, never accumulate disengage moves, and never leave the board. Range stance, hold, formation, escort, and retreat conditions are no-ops. Tactics that only change movement (Disengage, Disengage if Challenged, Minimize Damage to Self) do **not** stop the base firing: it still uses the plan's targets, fire mode, attack-who and slot rules, and it shoots in initiative order. Dump cargo does not apply.

The D4 / E2 starbase-range AI fix applies whenever a ship moves relative to a base. Targeting `class: starbase` remains available on every plan.

**UI.** The starbase panel has the same plan dropdown as a fleet, setting the "when I am alone" plan. If a same-owner fleet is already at the planet (or is shown as arriving), a banner reads: "This battle the starbase will use Fleet #<n>'s plan (<name>)." The dropdown still edits the alone-plan.

**Later (P7, unchanged):** `starbase: { engage: "always" | "afterShieldsDown" | "never", avoidRange }` on *fleet* plans, as a ship-side engagement rule toward enemy bases.

### 10.7 Roles, formations and stations (later)
- **Token role**, set per design in `tokenOverrides[].role`: `line`, `screen`, `flank`, `rear`, `escort`, `skirmisher`, `picket`. A role supplies a default stance and placement.
- **Deployment zone**: tokens deploy within 5x5 of the anchor by role [Invented]:
  - screen: 2 squares toward the enemy centroid
  - rear: 2 squares back
  - flank: ±2 squares sideways
  - line: on the anchor
- **Station keeping**: `formation: { keep, stationWeight }` adds `stationWeight x distanceFromStation` to the move score, so the group moves as a body. Station = the line group's centroid + role offset. Default weight 0.5 x the average volley [Invented].
- **Allied co-deployment**: `formation.deployWithPlayer` lets allies share an anchor.

### 10.8 Escort orders (later)
`escort: { protect: OwnSelector, radius, intercept }`
- The token keeps within `radius` of the nearest protected token.
- With `intercept`, it prefers enemy tokens that fired at a protected token in the previous round. The engine keeps a per-token `firedAtBy` memory.

### 10.9 Conditional rules (later; schema reserved in v1)
`rules: [{ if: Condition, then: PlanPatch, once? }]`
- Evaluated in order at round start (after regen) and at step 14. The first matching rule wins for each field.
- The condition set is closed (no expression language):
  - `enemyHas {has[]}`
  - `enemyCount {match, gte|lte}`
  - `ownArmorPct {lte}`
  - `round {gte|lte}`
  - `starbasePresent`
  - `enemyFasterThanUs`
  - `enemyOutrangesUs`
  - `shieldsDown: self|enemy`
  - `and` / `or` / `not`
- Example: *if the enemy has torpedoes and is not faster than us, then stance `pointBlank` and tactic `maximizeDamage`.*

### 10.10 Plan library, templates and sharing
- MVP: copy, rename, delete, set default. The list shows a "Stars! parity" badge when a plan uses only Stars! fields.
- Later:
  - Export/import a plan as JSON.
  - "Share with ally" copies a plan into an ally's library (needs diplomacy).
  - Community templates in `battle-plan-templates/<id>.json`, one file per template, as with the tech tree.

### 10.11 Plan preview and simulation (MVP, delivered with the Battle Lab)
- "Test this plan" in the plan editor opens the Battle Lab with this plan on a chosen fleet against a chosen opponent.
- It runs `simulateMany` over N seeds (default 25 [Invented]) and shows win %, average rounds, cost exchange, survivors per design, and the median replay.
- **A/B**: two plans, same fleets and seeds, results side by side.

### 10.12 Improvement list: MVP vs later

| # | Improvement | MVP? | Phase |
|---|---|---|---|
| 1 | Stars! parity plans (targets, 6 tactics, attack who, dump cargo, Default, templates, 32 plans) | **MVP** | engine P2/P3, UI P5 |
| 2 | Ordered target priority list (up to 8 selectors) | **MVP** | P5 |
| 3 | Rich target selectors (hull type/id, design, size rank, has-weapon/shields, derived role, damaged, player) | **MVP** | P5 |
| 4 | Attack Who as a list of players | **MVP** | P5 |
| 5 | Fire modes: attractiveness / focus / finishWounded / spread / biggestThreat | **MVP** | P5 |
| 6 | Range stance: auto / maxRange (kite) / allWeapons / pointBlank / hold / exact | **MVP** | P5 |
| 7 | Retreat conditions (armour %, ships %, shields down, armour damaged, outnumbered, round, flagship lost, allies retreating; token or fleet scope) | **MVP** | P5 |
| 8 | Per-design overrides inside a fleet | **MVP** | P5 |
| 9 | Starbase-range AI fix (D4) | **MVP** | P3 |
| 10 | Plan preview and A/B simulation | **MVP** | P6 |
| 11 | Decision trace ("Why?" in viewer) | **MVP** | P3 record, P4 UI |
| 12 | Per-slot fire rules | Later | P7 |
| 13 | Hold fire / ambush | Later | P7 |
| 14 | Avoid-range-of selectors | Later | P7 |
| 15 | Starbase has its own plan; same-owner fleet present → adopt that fleet's plan (cost, then fleetNum, then id); movement parts ignored | **MVP** | P5 |
| 16 | Roles, deployment zones, formations, station keeping | Later | P7 |
| 17 | Escort / protect-this-design with intercept | Later | P7 |
| 18 | Conditional if/then rules (schema reserved now) | Later | P7 |
| 19 | Allied co-deployment | Later | P7 |
| 20 | Plan export/import, ally sharing, community templates | Later | P7/P8 |


---

## 11. Battle plan JSON schema (v1)

File: `contracts/schema/battle-plan.schema.json` (JSON Schema 2020-12, like the tech-tree schemas). It compiles under Ajv 2020 in strict mode, and the example plans below validate against it.
- Plans are stored per player by `backend/src/battle-store.ts`.
- Built-in templates live in `engine/src/battle/plan-templates/<id>.json`.
- Runtime player plans live under `backend/data/battle-plans/<player>/<id>.json`, which is gitignored like other runtime data.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "battle-plan.schema.json",
  "title": "BattlePlan",
  "description": "Battle plan v1. Stars! parity fields plus MVP improvements. Fields described as LATER are stored and validated but ignored by engine v1.",
  "type": "object",
  "additionalProperties": false,
  "required": ["schemaVersion", "id", "name", "targets", "tactic", "attackWho"],
  "properties": {
    "schemaVersion": {"const": 1},
    "id": {"type": "string", "pattern": "^[a-z0-9][a-z0-9-]{0,47}$"},
    "name": {"type": "string", "minLength": 1, "maxLength": 32},
    "isDefault": {"type": "boolean", "default": false},
    "builtIn": {"type": "boolean", "default": false},
    "notes": {"type": "string", "maxLength": 500},
    "targets": {"type": "array", "minItems": 1, "maxItems": 8, "items": {"$ref": "#/$defs/targetSelector"}},
    "tactic": {"$ref": "#/$defs/tactic"},
    "attackWho": {
      "oneOf": [
        {"enum": ["nobody", "enemies", "enemiesAndNeutrals", "everyone"]},
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["players"],
          "properties": {
            "players": {"type": "array", "minItems": 1, "uniqueItems": true, "items": {"type": "integer", "minimum": 1}}
          }
        }
      ]
    },
    "dumpCargo": {"type": "boolean", "default": false},
    "fireMode": {"$ref": "#/$defs/fireMode"},
    "range": {"$ref": "#/$defs/range"},
    "retreat": {"$ref": "#/$defs/retreat"},
    "tokenOverrides": {
      "type": "array",
      "maxItems": 16,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["match"],
        "properties": {
          "match": {"$ref": "#/$defs/ownSelector"},
          "role": {"enum": ["line", "screen", "flank", "rear", "escort", "skirmisher", "picket"]},
          "patch": {"$ref": "#/$defs/planPatch"}
        }
      }
    },
    "slotRules": {"description": "LATER (P7)", "type": "array", "items": {"$ref": "#/$defs/slotRule"}},
    "holdFire": {
      "description": "LATER (P7)",
      "type": "object",
      "additionalProperties": false,
      "properties": {"untilRound": {"type": "integer", "minimum": 1, "maximum": 32}, "untilFiredUpon": {"type": "boolean"}}
    },
    "avoid": {
      "description": "LATER (P7)",
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["match"],
        "properties": {
          "match": {"$ref": "#/$defs/targetSelector"},
          "extraSquares": {"type": "integer", "minimum": 0, "maximum": 6}
        }
      }
    },
    "starbase": {
      "description": "LATER (P7)",
      "type": "object",
      "additionalProperties": false,
      "properties": {"engage": {"enum": ["always", "afterShieldsDown", "never"]}, "avoidRange": {"type": "boolean"}}
    },
    "formation": {
      "description": "LATER (P7)",
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "keep": {"type": "boolean"},
        "stationWeight": {"type": "number", "minimum": 0},
        "deployWithPlayer": {"type": "integer", "minimum": 1}
      }
    },
    "escort": {
      "description": "LATER (P7)",
      "type": "object",
      "additionalProperties": false,
      "required": ["protect"],
      "properties": {
        "protect": {"$ref": "#/$defs/ownSelector"},
        "radius": {"type": "integer", "minimum": 0, "maximum": 10},
        "intercept": {"type": "boolean"}
      }
    },
    "rules": {
      "description": "LATER (P7). Conditional plan patches, first match wins per field.",
      "type": "array",
      "maxItems": 16,
      "items": {"$ref": "#/$defs/rule"}
    }
  },
  "$defs": {
    "tactic": {
      "enum": [
        "disengage",
        "disengageIfChallenged",
        "minimizeDamageToSelf",
        "maximizeNetDamage",
        "maximizeDamageRatio",
        "maximizeDamage"
      ]
    },
    "fireMode": {
      "enum": ["attractiveness", "focus", "finishWounded", "spread", "biggestThreat"],
      "default": "attractiveness"
    },
    "has": {
      "enum": [
        "beam",
        "torpedo",
        "capitalMissile",
        "sapper",
        "gatling",
        "rangeZero",
        "bomb",
        "shields",
        "noShields",
        "jammer",
        "computer"
      ]
    },
    "range": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "stance": {"enum": ["auto", "maxRange", "allWeapons", "pointBlank", "hold", "exact"], "default": "auto"},
        "distance": {"type": "integer", "minimum": 0, "maximum": 19}
      },
      "if": {"properties": {"stance": {"const": "exact"}}, "required": ["stance"]},
      "then": {"properties": {"distance": {"type": "integer"}}, "required": ["distance"]}
    },
    "targetSelector": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "class": {
          "enum": ["none", "any", "starbase", "armed", "bombersFreighters", "unarmed", "fuelTransports", "freighters"]
        },
        "hullType": {"type": "array", "items": {"type": "string"}},
        "hullId": {"type": "array", "items": {"type": "string"}},
        "designId": {"type": "array", "items": {"type": "string"}},
        "sizeRank": {
          "type": "object",
          "additionalProperties": false,
          "properties": {
            "min": {"type": "integer", "minimum": 1, "maximum": 5},
            "max": {"type": "integer", "minimum": 1, "maximum": 5}
          }
        },
        "has": {"type": "array", "items": {"$ref": "#/$defs/has"}},
        "role": {"type": "array", "items": {"enum": ["screen", "capital", "escort", "bomber", "freighter"]}},
        "damaged": {"type": "boolean"},
        "player": {"type": "array", "items": {"type": "integer", "minimum": 1}}
      }
    },
    "ownSelector": {
      "type": "object",
      "additionalProperties": false,
      "minProperties": 1,
      "properties": {
        "designId": {"type": "array", "items": {"type": "string"}},
        "hullId": {"type": "array", "items": {"type": "string"}},
        "hullType": {"type": "array", "items": {"type": "string"}},
        "has": {"type": "array", "items": {"$ref": "#/$defs/has"}}
      }
    },
    "planPatch": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "targets": {"type": "array", "minItems": 1, "maxItems": 8, "items": {"$ref": "#/$defs/targetSelector"}},
        "tactic": {"$ref": "#/$defs/tactic"},
        "fireMode": {"$ref": "#/$defs/fireMode"},
        "range": {"$ref": "#/$defs/range"},
        "retreat": {"$ref": "#/$defs/retreat"}
      }
    },
    "retreat": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "mode": {"enum": ["any", "all"], "default": "any"},
        "scope": {"enum": ["token", "fleet"], "default": "token"},
        "when": {"type": "array", "maxItems": 8, "items": {"$ref": "#/$defs/retreatCondition"}}
      }
    },
    "retreatCondition": {
      "type": "object",
      "minProperties": 1,
      "maxProperties": 1,
      "additionalProperties": false,
      "properties": {
        "armorLostPct": {"type": "number", "minimum": 0, "maximum": 100},
        "shipsLostPct": {"type": "number", "minimum": 0, "maximum": 100},
        "shieldsDown": {"const": true},
        "armorDamaged": {"const": true},
        "outnumbered": {
          "type": "object",
          "additionalProperties": false,
          "required": ["ratio"],
          "properties": {"ratio": {"type": "number", "exclusiveMinimum": 0}}
        },
        "round": {
          "type": "object",
          "additionalProperties": false,
          "required": ["gte"],
          "properties": {"gte": {"type": "integer", "minimum": 1, "maximum": 32}}
        },
        "designLost": {"type": "string"},
        "alliesRetreating": {"const": true}
      }
    },
    "slotRule": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "weaponKind": {"enum": ["beam", "torpedo", "sapper", "gatling", "capitalMissile"]},
        "componentId": {"type": "string"},
        "targets": {"type": "array", "minItems": 1, "maxItems": 8, "items": {"$ref": "#/$defs/targetSelector"}},
        "fireMode": {"$ref": "#/$defs/fireMode"},
        "holdFire": {"type": "boolean"}
      }
    },
    "condition": {
      "type": "object",
      "minProperties": 1,
      "maxProperties": 1,
      "additionalProperties": false,
      "properties": {
        "enemyHas": {
          "type": "object",
          "additionalProperties": false,
          "required": ["has"],
          "properties": {"has": {"type": "array", "items": {"$ref": "#/$defs/has"}}}
        },
        "enemyCount": {
          "type": "object",
          "additionalProperties": false,
          "properties": {
            "match": {"$ref": "#/$defs/targetSelector"},
            "gte": {"type": "integer", "minimum": 0},
            "lte": {"type": "integer", "minimum": 0}
          }
        },
        "ownArmorPct": {
          "type": "object",
          "additionalProperties": false,
          "required": ["lte"],
          "properties": {"lte": {"type": "number", "minimum": 0, "maximum": 100}}
        },
        "round": {
          "type": "object",
          "additionalProperties": false,
          "properties": {"gte": {"type": "integer", "minimum": 1}, "lte": {"type": "integer", "minimum": 1}}
        },
        "starbasePresent": {"const": true},
        "enemyFasterThanUs": {"const": true},
        "enemyOutrangesUs": {"const": true},
        "shieldsDown": {"enum": ["self", "enemy"]},
        "and": {"type": "array", "minItems": 2, "items": {"$ref": "#/$defs/condition"}},
        "or": {"type": "array", "minItems": 2, "items": {"$ref": "#/$defs/condition"}},
        "not": {"$ref": "#/$defs/condition"}
      }
    },
    "rule": {
      "type": "object",
      "additionalProperties": false,
      "required": ["if", "then"],
      "properties": {
        "if": {"$ref": "#/$defs/condition"},
        "then": {"$ref": "#/$defs/planPatch"},
        "once": {"type": "boolean"}
      }
    }
  }
}
```

**Default plan (parity):**
```json
{ "schemaVersion": 1, "id": "default", "name": "Default", "isDefault": true, "builtIn": true,
  "targets": [ { "class": "armed" }, { "class": "any" } ],
  "tactic": "maximizeDamageRatio", "attackWho": "enemies", "dumpCargo": false }
```

**Improved plan using MVP fields:**
```json
{ "schemaVersion": 1, "id": "missile-wall", "name": "Missile Wall",
  "targets": [ { "class": "armed", "has": ["noShields"], "sizeRank": { "min": 4 } }, { "class": "armed" }, { "class": "any" } ],
  "tactic": "maximizeDamageRatio", "attackWho": "enemies", "fireMode": "finishWounded",
  "range": { "stance": "maxRange" },
  "retreat": { "mode": "any", "scope": "fleet", "when": [ { "armorLostPct": 60 }, { "outnumbered": { "ratio": 3 } } ] },
  "tokenOverrides": [ { "match": { "has": ["beam"] }, "role": "screen",
                        "patch": { "range": { "stance": "pointBlank" }, "tactic": "maximizeDamage", "fireMode": "spread" } } ] }
```

**Plan using LATER fields** (validates now, and is ignored by engine v1 apart from its parity and MVP fields):
```json
{ "schemaVersion": 1, "id": "bodyguard", "name": "Bodyguard",
  "targets": [ { "class": "armed" }, { "class": "any" } ],
  "tactic": "maximizeDamage", "attackWho": { "players": [2, 3] },
  "escort": { "protect": { "hullId": ["battleship"] }, "radius": 2, "intercept": true },
  "slotRules": [ { "weaponKind": "sapper", "targets": [ { "has": ["shields"] } ] } ],
  "rules": [ { "if": { "and": [ { "enemyHas": { "has": ["torpedo"] } }, { "not": { "enemyFasterThanUs": true } } ] },
               "then": { "range": { "stance": "pointBlank" }, "tactic": "maximizeDamage" } } ] }
```

**Validation beyond the schema** (`engine/src/battle/plans.ts`, unit tested):
- Entries after a `{ "class": "none" }` selector are an error.
- Every `designId`, `hullId` and `componentId` must exist (design ids must be the owner's). This is checked in the backend.
- Exactly one plan per player has `isDefault`, and its id is `default`. It cannot be deleted or renamed.
- `range.stance = "exact"` needs `distance` (the schema enforces it). `distance` must be ≤ `board.width - 1` (engine).
- The number of plans per player is ≤ `plans.maxPerPlayer`.
- Fields marked LATER are stored. The editor shows them disabled with a "coming later" tag, and engine v1 ignores them, which is logged once per battle in `decision` traces.
- **Legacy form** `{ primary, secondary, tactic, attackWho, dumpCargo }` converts to `targets: [{class: primary}, {class: secondary}]` (secondary `none` is dropped). The converter is tested both ways.

---

## 12. Battle configuration (`battle.config.json`)

```json
{
  "schemaVersion": 1,
  "featureFlags": { "battleLab": true },
  "board": { "width": 20, "height": 20, "startGap": 15 },
  "scale": { "range": 1, "movement": 1, "pointBlankRange": 0 },
  "rounds": { "max": 22 },
  "tokens": { "max": 256 },
  "movement": { "massVariance": 0.15, "disengageMovesS": 7 },
  "speed": { "minMq": 2, "maxMq": 16, "cargoDumpPenaltyMq": 1 },
  "beam": { "rangeDropoff": 0.10 },
  "torpedo": { "missSplash": 0.125, "expectedValueAbove": 0, "minAccuracy": 0.01, "capitalMissileMultiplier": 2 },
  "jammer": { "cap": 0.95, "starbaseMultiplier": 0.75 },
  "starbase": { "rangeBonusS": 1, "canInitiate": false, "adoptOwnerFleetPlan": true, "adoptAlliedFleetPlan": false },
  "initiative": { "max": 63 },
  "exploits": {
    "armorPrecision": "exact",
    "respectStarbaseRangeBonus": true,
    "tokenAdmission": "armedThenCost",
    "deflectorIntegerRounding": false,
    "accountForTorpedoKillCap": false
  },
  "plans": { "maxPerPlayer": 32, "maxTargets": 8, "screenCostFraction": 0.15, "outnumberedDefaultRatio": 3 },
  "salvage": { "fraction": 0.3333333333 },
  "race": { "RegeneratingShields": { "shieldBonus": 0.5, "armorPenalty": 0.5, "regenPerRound": 0.15 },
            "AdvancedCapitalShips": { "armorBonus": 0.25, "hulls": ["cruiser", "battleship", "dreadnought"] },
            "NoCapitalShipMissiles": { "beamBonus": 0.2 } },
  "sandbox": { "defaultSeeds": 25, "maxSeeds": 500 },
  "viewer": { "msPerPhase": 400, "roundTicks": 22 }
}
```
- `speed.minMq` / `speed.maxMq` are only the post-dampener clamp and **must match** the designer `movement.min` / `movement.max` (default 2..16). War Monger, mass-per-engine and the movement kernel live in the designer config, not here.
- `featureFlags.battleLab` follows the tech-editor flag pattern in `research.config.json`. When it is false, the Battle Lab tab is hidden and the `simulate*` routes return 404. It defaults to **false** in production and true in dev.
- **Parity preset** (`battle.config.parity.json`): board 10x10, `scale.range` / `scale.movement` 1, `pointBlankRange` 0, `rounds.max` 16, `speed.maxMq` 10, `exploits.armorPrecision` 512, `respectStarbaseRangeBonus` false, `tokenAdmission` "fleetNumber", `torpedo.expectedValueAbove` 200. Used for the Stars! goldens in §15.2 and a "Stars! parity" toggle in the Lab. The default 20x20 / 22-round config is the live game.
- The backend computes `configHash` (sha1 of the normalised config with `node:crypto`; the engine cannot import crypto) and stamps it on records, so stale goldens are visible.

---

## 13. Battle Screen (viewer) UI

### 13.1 Layout and style principles
- **Layout**:
  - Content column `max-width: 1180px; margin: 0 auto; padding: 24px 32px`. The board never stretches to the window.
  - Regions are separated by 20-24px gaps.
  - Panels follow `research.css`: `background: var(--panel)`, `border: 1px solid var(--line)`, `border-radius: 10px`, `padding: 12-16px`.
  - Theme tokens from `web/src/styles.css`: `--bg`, `--panel`, `--ink`, `--muted`, `--line`, `--accent`, `--danger-*`.
- **Stars! VCR styling** (M15 VCR figure; CS `BattleBoard*.svelte`):
  - Near-black board (`#05070c`) with thin grey grid lines (`#2a3242`).
  - Each token is drawn as a race-colour chip with its hull icon and a ship-count badge. A "+N" badge marks extra tokens in a square.
  - **Blue frame** (`--accent`) on the selected token, and a **red tint** on the token being attacked (M15 legend).
  - Beams draw a solid line from shooter to target. Torpedoes draw a dashed line with a hit/miss tally.
  - Moves animate one square per phase.
  - Text uses Stars! wording: "Round 3 of 22", "Phase 12 of 48", damage "10@33%". The round total is `rounds.max` (22 in the default game, 16 in the parity preset).
- **Board size**: 20 cells x 26px = **520px** square, with coordinates every 5 squares on the top and left edges.
  - Under 960px viewport width, cells shrink to 20px (400px) and the side panel moves below the board.
  - The board never exceeds 520px.
- **Keyboard**:
  - `Space` play/pause
  - `←`/`→` phase
  - `Shift+←`/`→` round
  - `Home`/`End`
  - `+`/`-` speed
  - `Esc` clears the selection
- **Accessibility**: every token has an aria-label (owner, design, count, damage), the event log is readable text, and colour is never the only cue (selection also uses the frame; attacked tokens also get a ✕ glyph).

### 13.2 Wireframe
```
┌──────────────────────────────── centred, max-width 1180 ────────────────────────────────┐
│ Battle at Altair · Year 2431 · 3 sides · 41 ships    [Battle report]  [Open in Lab]     │
│                                                                                         │
│ ┌────────── Board 520 x 520 ──────────┐    ┌──────── Selection (360) ──────────┐        │
│ │ 0    5    10   15  19               │    │ ■ Hammer BB x4 · Jason (WM)        │        │
│ │ . . . . . . . . . . . . . . . . . . │    │ Battleship · Init 13 · 3 sq/round  │        │
│ │ . [J4]. . . . . . . . . . . . . . . │    │ Armor 2,900/ship · 2@12%           │        │
│ │ . . . . \ . . . . . . . . . . . . . │    │ Shields 1,240/1,600 ▓▓▓▓▓▓▓░░      │        │
│ │ . . . . . \ . . . [A6+2] . . . . . .│    │ Plan: Missile Wall · Max dmg ratio │        │
│ │ . . . . . . . . . . . . . . . . . . │    │ Target: Raider DD x6 (armed)       │        │
│ │              ... 20 x 20 ...         │    │ 6x Disruptor r4 · 4x Jihad r10     │        │
│ └─────────────────────────────────────┘    │ [Design details]   [ ] Why?         │        │
│                                            │ ────────────────────────────────── │        │
│                                            │ Square (8,10): 3 tokens · 9 ships   │        │
│                                            │  > Raider DD x6  > Scout x2  > ...  │        │
│                                            └────────────────────────────────────┘        │
│                                                                                         │
│ ┌─────────────────────────────── Playback ──────────────────────────────────────────┐   │
│ │ |<   <<   <   [ > / || ]   >   >>   >|    Round 3 of 22 · Phase 12 of 48   ½ 1 2 4 │   │
│ │ rounds |--●--|----|----|----|----| ... 22      (dots mark kills)                   │   │
│ └───────────────────────────────────────────────────────────────────────────────────┘   │
│                                                                                         │
│ ┌──── Event log  [All ▾] [Mine] [Kills] ────┐   ┌──── Damage this battle ──────────┐    │
│ │ R3  Hammer BB x4 fires Disruptor at       │   │         Dealt  Taken  Lost  Fled │    │
│ │     Raider DD x6: 410 shields, 120 armor  │   │ Jason   8,400  3,100    2     0  │    │
│ │ R3  Raider DD x6 moves (9,10) -> (8,10)   │   │ AI-2    3,100  8,400    9     1  │    │
│ └───────────────────────────────────────────┘   └──────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

### 13.3 Playback model
- **Phase = one record event** (M23: "one phase is a single token moving or firing").
- **Controls**: start, back a round, back a phase, play/pause, forward a phase, forward a round, end. These are the six M15 VCR buttons plus round jumps.
- **Round scrubber**: `rounds.max` ticks (22 in the default game, 16 in the parity preset), with dots for kills. Clicking a tick jumps to the first phase of that round.
- **Speed**: ½x, 1x, 2x or 4x, where 1x = `viewer.msPerPhase` (400 ms [Invented]). Moves animate over 60% of the phase, and shots flash for 50%.
- **State**: a pure `foldRecord(record, seq)` in `web/src/battle/fold.ts` (unit tested) rebuilds state. Snapshots at each round start keep seeking cheap.
- **Selection**: click a token to select it. During playback the active token is auto-selected unless the user pinned one (a pin icon). Clicking a square lists its tokens.

### 13.4 Panels
- **Token detail**:
  - owner, design, hull, count, "C@P%" damage, shield pool bar, armour per ship, initiative, moves this round
  - weapons (count, name, range in B-squares with the S-range in a tooltip, initiative)
  - resolved plan (tactic, target list, stance, fire mode) and current target
  - "Design details" opens the ship designer's read-only view if it exists, or a stats modal otherwise
  - "Why?" lists `decision` events when present
- **Event log**: a virtualised list synced to playback, with filters for all, a player, kills only and the selected token. Lines use Stars!-style text.
- **Battle Summary report** (M15 Battle Report columns):
  - Columns: Location, SB (O/T), Sides, Units, Ours, Theirs, Ours lost, Theirs lost, Result.
  - Per player: dealt/taken, lost/fled, resources and minerals lost, salvage, end reason.
  - The battle list (`GET /api/battles`) is shown as this table, and double-clicking a row opens the viewer (M15).

### 13.5 Battle Lab (sandbox, feature-flagged)
Used to compose and run battles before fleets exist in the galaxy.
- **Sides**: 2-8 columns. Each has a player name, PRT/LRT (race modifiers), relation chips to the other sides, and fleets. A fleet is designs × counts, taken from the ship designer's saved designs, or from seed designs in `engine/src/battle/fixtures/designs/*.json` until the designer exists. Each fleet has a plan.
- **Location**: deep space, or a planet with an optional starbase design.
- **Run**:
  - one seed opens the viewer
  - "Run 25 seeds" shows the summary (§14)
  - "Compare plans" runs A/B (§10.11)
- **What-if config panel**: scales, `rounds.max`, `speed.maxMq`, start gap, and the §3.5 exploit toggles (including a one-click "Stars! parity" preset). It is never saved to the game config, and the run shows a "non-default config" banner.
- The Lab uses the same centred column and panel style as the viewer.

### 13.6 Plan editor
- Two columns inside the centred layout:
  - Left: the plan list (Default pinned, built-ins badged, "N of 32").
  - Right: fields in groups. (1) Targets, an ordered list with drag handles and a selector builder per row. (2) Tactic and Attack Who. (3) Range stance and fire mode. (4) Retreat. (5) Per-design overrides. (6) "Coming later" fields, collapsed and disabled.
- Inline validation messages. A read-only, collapsible JSON preview for power users.
- "Test this plan" opens the Lab prefilled.
- Fleet integration: wherever a fleet is shown (Lab now, fleet panel later), a plan dropdown has "Battle plans…" at the bottom, as in Stars!' Fleet Composition tile (M15).

---

## 14. Sandbox and simulator hook (ship designer integration)

```ts
simulateMany(setup, seeds, config) -> BattleSimSummary
type BattleSimSummary = {
  runs: number; seeds: number[];
  winRateByPlayer: Record<number, number>;  // winner = only side with ships left; at round limit, the side with most surviving cost
  drawRate: number; avgRounds: number;
  avgSurvivorsByDesign: Record<string, number>;
  costExchange: Record<number, number>;     // (enemy resources+minerals destroyed) / (own lost)
  avgDamageDealt: Record<number, number>; avgDamageTaken: Record<number, number>;
  sampleSeed: number;                       // seed of the median-outcome run, for replay
};
```
- **Backend routes** (simulate routes behind `featureFlags.battleLab` until turn integration):
  - `POST /api/battles/simulate` with `{ setup, configOverride? }` returns `{ id, record }`. The record is stored so it can be reopened.
  - `POST /api/battles/simulate-many` with `{ setup, seeds?, count?, configOverride? }` returns `{ summary, sampleId }`. With `count`, the seeds are `hash32("${setup.seed}:${i}")`.
  - `POST /api/battles/equal-cost` with `{ designA, designB, budgetResources }` returns counts for an equal-resource matchup, with the remainder reported.
  - `GET /api/battles` returns summaries. `GET /api/battles/:id` returns the record.
  - `GET /api/battle-plans/:player`, plus `PUT` and `DELETE` on `/api/battle-plans/:player/:id`.
- **Ship designer hook**: the designer spec (§10.5) defines `BattleSimulator` and `getBattleSimulator()` in `engine/src/design/battle-hook.ts`. These return null until something registers a simulator, and the sandbox "Quick battle" button stays disabled until then.
  - Battle P6 implements and registers it (`registerBattleSimulator(createBattleSimulator(config))` in `engine/src/battle/index.ts`).
  - `simulate({ seed, sides, rounds })` maps each side to a player (relations all enemy) and a fleet of `{ spec, designId, count }` tokens, using the side's plan or Default. It runs `runBattle` and returns the designer's `BattleSummary`: `winnerSide`, `rounds`, per-side survivors, `damageDealt` and `costLost`, with `log` = the full `BattleRecord`.
  - Monte Carlo (N runs) uses `simulateMany`.
  - The designer's sandbox routes (`/api/sandbox/*`, flag `FEATURE_BALANCE_SANDBOX`) call this. The Battle Lab routes below are the battle feature's own (flag `featureFlags.battleLab`). Both flags are off in production.
  - "Open in Battle Screen" stores the sample record and opens it by id.
- **Performance budget**: 25 seeds of 2 x 20 tokens in under 2 s on CI. One battle with 256 tokens in under 500 ms (a `perf` test, reported but not failing CI).

---

## 15. Acceptance criteria

1. **Determinism**:
   - The same setup and config give a byte-identical record (stable key order) on repeated runs and when the setup's arrays are shuffled before the call.
   - A different seed changes records that involve random events.
   - The engine passes the existing `engine/test/purity.test.ts`.
2. **Parity mode** (the parity preset of §12) passes the hand-checked Stars! cases as golden tests:
   - Moves-per-round table: all 8 speeds × 4 rounds.
   - Beam dropoff: 100 dp, range 3, distance 2. The CS formula gives 93; M23 says 94. Assert 93 and note the manual's rounding [Uncertain].
   - Jammers: three 20% jammers vs a 75% torpedo give 38.4% (M23 "38%").
   - Computers: a 75% torpedo with one 50% computer gives 87.5% (M23 "88%"). With two 30% computers, 75 + 25 × (1 - 0.49) = 87.75%.
   - Jam vs comp: jam 50% vs comp 45% gives a 5% net accuracy decrease, and jam 30% vs comp 40% gives a 10% net inaccuracy decrease (M23).
   - Capacitors: 100 dp with three 10% caps = 133 dp.
   - Beam overflow: a 1000 dp volley from a ≥4-ship token at a 500-armour token in a square with ten 150-armour single-ship tokens destroys the target plus 3 others and leaves one at 33% (M23).
   - Shield pool: 20 ships × 20 shields = 400 pool (M23).
   - Torpedo kills ≤ hits. Capital doubling only when the pool is 0. Sappers never touch armour. Gatlings hit every token in range with no dropoff.
   - Disengage leaves after 7 moves.
   - A starbase plus an armed enemy whose plan is Nobody gives no battle.
   - Friend support joins. "Both friends fighting" stays out.
3. **Default mode** (20×20, scales 1/1, 22 rounds, cap 4 squares, gap 15): first-fire rounds match the table in §4.1, ±1, for the tabulated speed/range pairs (including 0.75+0.75 range 3 = round 8, and 1 vs starbase range 7 = round 8). A speed-0.5 fleet vs a range-3 starbase is allowed to run to the clock (documented edge case). Speed-14 mq and 16 mq ships are not clamped back to 10.
4. **Multi-party**: a 3-way battle (A vs B, B vs C, A neutral to C) completes. A never fires on C, and `hostility` matches §9.2.
5. **Plans**:
   - Each MVP item in §10.12 has an engine test that shows changed behaviour against the parity baseline. Examples: `maxRange` keeps a range-6 missile token at distance ≥ 10 B for 3+ rounds against a slower beam token; `focus` puts at least 70% of a fleet's volleys on one target in round 1 when several are in range.
   - The legacy primary/secondary form and the v1 targets form give identical records.
6. **Viewer**:
   - Every event type renders.
   - The board stays ≤ 520px, centred, with ≥ 20px gutters at 1280 and 1920 widths.
   - Stepping through every phase of each golden record matches the `foldRecord` snapshots.
   - Keyboard shortcuts work, and there is no layout shift during playback.
7. **Lab flag**: with `featureFlags.battleLab` false, the Lab is hidden and its routes return 404.
8. **Sandbox**: re-running `sampleSeed` reproduces the stored sample record.
9. **CI** is green: `npm test`, `npm run typecheck`, `npm run build`.

---

## 16. Phased build (each phase is its own PR)

**Branch rules (Jason)**: never push to or merge into `main`. Each phase is a separate branch `cursor/battle-<phase>-<suffix>` and a separate PR, left unmerged for Jason to review. When a phase depends on an unmerged phase, branch from it (stacked PR) and say so in the PR body. Every PR lists its tests and has screenshots for UI phases.

| Phase | PR | Contents | Depends on |
|---|---|---|---|
| P0 | docs: battle screen spec | This file → `docs/specs/battle-screen-spec.md` and the prompt | none |
| P1 | feat(contracts): battle schemas and config | Types; setup/plan/record/config schemas; `battle.config.json` and the parity preset; built-in plan templates; schema tests (examples valid, bad examples rejected) | P0 |
| P2 | feat(engine): battle setup, hostility and movement | config loader, seed, tokens and cap, start positions, design-stats adapter that reads `DesignSpec.movementMq` (§5, must not recompute the kernel), dump/dampener/scale, moves schedule, impulse order, move AI for 6 tactics, disengage. Weapons stubbed. Tests: tables, anchors 1-20 players, hostility cases, designer movement examples after scale, determinism. | P1 |
| P3 | feat(engine): weapons, damage and battle record | beams (dropoff, overflow, gatling, sapper, range-0), torpedoes (accuracy, splash, kill cap, capital double), attractiveness, parity targeting, shields/armour/kills, RS regen, starbase rules, D4, end conditions, salvage, record, decision trace. Parity goldens (§15.2) and ≥ 6 default-mode goldens. Split into P3a beams and P3b torpedoes+record if it goes over ~1,500 lines. | P2 |
| P4 | feat(web): battle screen viewer | `GET /api/battles(/:id)`, flagged `POST /api/battles/simulate`, `fold.ts`, board, panels, playback, log, summary report, keyboard, styles. Ships with fixture records so it can be reviewed without the Lab. | P3 |
| P5 | feat(battle): battle plans v1 | Plan store and API, plan editor UI, `plans.ts` resolution and overrides, §10.12 MVP items 2-8, and starbase plans (§10.6, item 15): own plan, same-owner fleet adoption, deterministic tie-break, movement parts ignored. One test per item. | P3 (UI part needs P4) |
| P6 | feat(battle): battle lab and simulation | Lab page, `simulateMany`, `simulate-many` and `equal-cost` routes, plan preview and A/B, ship-designer hook (or a documented endpoint plus fixtures if the designer has not landed) | P4, P5 |
| P7.x | one PR per later item | per-slot rules, hold fire, avoid, fleet-side starbase engagement options, roles/deployment/formations, escort, conditional rules, co-deploy, export/import | P5 |
| P8 | feat(turn): resolve battles in the turn | When fleets exist: detect co-located hostile fleets after movement, build the setup, persist losses/damage/salvage, battle messages, Battle Report | fleets feature |
| Data (optional) | fix(tech-tree): maneuver engine `idealSpeed` | Write `stats.idealSpeed` 7/8/9/10 onto Vector / Ion / Plasma / Gravimetric so the designer placeholder `6 + battleSpeedBonus` is unused. Not required for battle. | PR #11 or designer data |

---

## 17. Test plan

- **Unit tests** (`engine/test/battle-*.test.ts`, using `node:test` and `node:assert/strict` like the existing tests):
  - moves schedule
  - impulse order and mass-variance determinism
  - speed: designer §4.8.1 examples survive the dump / dampener / ×1 scale path; empty maneuver slot is **not** capped at 4 mq; a 14 mq design is not clamped to 10; 18 raw mq clamps to 16; WM +2 is not applied twice; mid-load uses `starsMq` with actual mass; starbases stay at 0
  - anchors for 1-20 players
  - hostility graph
  - token cap fair share
  - attractiveness vs hand-computed CS values
  - beam/torpedo math
  - kills and C@P% bookkeeping
  - plan resolution, legacy conversion and validation
  - one test per MVP plan improvement, including starbase plan adoption and the multi-fleet cost/fleetNum/id tie-break
  - each default-on exploit fix in §3.5 (E1 exact armour can deal less than 0.2 %; E2 AI stays out of effective starbase range; E3 overflow drops chaff not capitals; E4 deflector factor is exact `0.9^n`; E7 always rolls torpedoes). The parity preset restores E1, E2, E3 and E7.
- **Golden battle records** (`engine/test/golden/<name>.setup.json` paired with `<name>.record.json`), at least 12 scenarios:
  - 1v1 beams; 1v1 torpedoes vs jammers; capital missiles vs shields
  - sappers + missiles combined arms; gatlings vs a chaff screen; range-0 vs a lighter target
  - starbase defence (E2 / D4 on and off); starbase adopts the highest-cost same-owner fleet plan, and uses its own plan when alone; disengage race; Disengage if Challenged
  - 3-way with a neutral; 4-way free-for-all
  - Regenerating Shields
  - token-cap overflow (300 tokens)
  - The test runs each setup and deep-compares the result.
  - `UPDATE_GOLDEN=1 npm test -w @jason-stars/engine` rewrites the records. Golden diffs must appear in the PR and are reviewed by hand, never silently refreshed.
- **Determinism**: run each golden 3 times, plus once with the setup arrays shuffled, and require identical JSON. The existing purity test covers `Math.random`/`Date`/I/O.
- **Property tests** (seeded loops, no new dependencies; 200 random small setups):
  - ships are conserved (start = survivors + destroyed + retreated + excluded)
  - shields ≥ 0
  - per-ship armour damage < armour
  - folding the record reproduces `result`
  - tokens stay on the board
  - a disengaging token never ends a step closer to every enemy when a farther square was open
- **Backend tests**, in the style of `backend/test/research-api.test.ts`:
  - flag off gives 404
  - plan CRUD and validation errors
  - simulate → fetch round trip
  - `sampleSeed` reproduces the sample
- **Web tests**:
  - `fold.ts` unit tests.
  - A viewer render smoke test if the repo has a web test runner by then. Otherwise PR screenshots at 1280 and 1920.
- **Perf**: the 256-token scenario, reported against the §14 budget.

---

## 18. Open questions for Jason

1. **Q1 Maneuver engine units and the movement model — resolved (Jason t60u).** Battle reads `DesignSpec.movementMq` from designer §4.8.1 (default `"stars"` model). A fitted maneuver engine supplies `idealSpeed` (or the placeholder `6 + battleSpeedBonus`) minus mass, counting travel + maneuver engines. Ships without a maneuver engine, and capitals with the slot left empty, use travel-engine speed with **no** 1.0-square cap. `battleSpeedBase` is unused. The legacy points model is not used in battle. The earlier draft rule `4×battleSpeedBase + bonus` with an empty-slot cap is withdrawn.
2. **Q2 Board scaling — resolved (Jason t61u, t62u, t64u).** 20×20 board, `scale.range = 1`, `scale.movement = 1` (weapon ranges and movement are *not* doubled), speed cap 4 squares (16 mq), 22 rounds. Starting anchors stay on the scaled Stars! table (2-player gap 15); typical fleets still have 14+ rounds of fire, so the starts are not moved (§4.1).
3. **Q3 Range-0 weapons — resolved (t62u).** Range-0 is the same square (`pointBlankRange` 0), as in Stars!.
4. **Q4 Armour precision — resolved (t61u, "remove stars exploits").** Exact damage; the 1/512 exploit is gone (§3.5 E1). The parity preset can restore 1/512 for goldens.
5. **Q5 Starbase AI range bug — resolved (t61u).** The AI includes the +1 bonus (§3.5 E2).
6. **Q6 Token cap**: keep 256, raise it for the bigger board, or remove it (craig-stars)?
7. **Q7 Default relations** until diplomacy exists: everyone enemy, or AI players neutral?
8. **Q8 Cargo-dump speed penalty** (craig-stars only, not in the Stars! docs): keep or drop?
9. **Q9 Built-in plan templates**: are my six right? The manual only documents Default.
10. **Q10 Retreated tokens**: they leave the battle. Should they also be forced off the location next turn (Stars! does not do this)?
11. **Q11 Tech gain from battle**: build it with turn integration (P8), or leave it out of this game?
12. **Q12 Starbase battle plans — resolved (Jason t61u).** Starbases have their own plan. A same-owner fleet at the location supplies the plan instead (highest present cost, then fleetNum, then id). Allied fleets do not, by default. Movement parts are ignored (§10.6).

---

## Appendix A. Stars! target classes and our data

| Stars! class | Token attribute (hull `hullType` + fitted parts) |
|---|---|
| Starbase | `hullType` is Starbase or OrbitalFort |
| Armed Ships | any beam or torpedo fitted, starbases included. Bombs alone do not count as armed (M15). |
| Bombers/Freighters | unarmed and (Bomber hull or bombs fitted, or a Freighter hull or cargo capacity > 0) |
| Unarmed Ships | unarmed and not a bomber |
| Fuel Transports | unarmed and `hullType` FuelTransport |
| Freighters | unarmed freighter that is not a bomber or fuel transport |

MultiPurposeFreighter hulls (Privateer, Rogue, Galleon, Meta Morph, Mini-Morph) count as freighters only when unarmed with cargo capacity. CS derives class from equipment the same way.

## Appendix B. Port map from craig-stars
| craig-stars (`cs/`) | ours (`engine/src/battle/`) |
|---|---|
| `battle.go` runBattle, prepareBattle, buildMovementOrder, getSortedWeaponSlots, fire*, applyWeaponDamage | `index.ts`, `movement.ts`, `weapons.ts`, `damage.ts` |
| `battle.go` getBattleHostility, addBattleRetaliation, addBattleSupport, battleStartingPositions | `hostility.ts`, `start-positions.ts` |
| `battlemovement.go` movementScore, getBestMoves, battleStepsToward | `move-ai.ts` (board-size aware) |
| `battleweapon.go` getAttractiveness, findTargets, getAccuracy, getBattleArmorDamage, getTorpedoVolleyDamage | `targeting.ts`, `weapons.ts`, `damage.ts` |
| `battletoken.go` battleAttributes, isTargetOf | `setup.ts`, `targeting.ts` |
| `battlerecord.go` | `record.ts`, `contracts/src/battle.ts` |
| `rules.go` BattleRules | `battle.config.json` |

Port the logic, not the Go style: small pure TypeScript functions. craig-stars is MIT-licensed (Copyright (c) 2022 sirgwain). Keep an MIT attribution comment at the top of any file ported from it.

## Appendix C. Invented numbers and rules (all config, all placeholders)
| Item | Value |
|---|---|
| Range / movement scale | **1 / 1** (Jason t62u). The older double-range / double-move drafts are withdrawn as defaults. |
| Point-blank range for range-0 weapons | **0** (same square, t62u) |
| Rounds | **22** default (t64u); parity preset 16 |
| Speed cap | **16 mq / 4 squares** (t61u), in the designer kernel (`movement.max`) and `speed.maxMq` |
| Disengage on 20×20 | **7** moves (Stars!, `scale.movement` 1) |
| Start gap | **15** (scaled Stars! anchors, kept after the 22-round timing check). Optional `board.startGap` if later tightened. Ring of radius 8 for >16 players. |
| Anchor mapping | `x ≤ 4 ? 2x : 2x+1` |
| Maneuver / travel battle speed | Not invented here. `DesignSpec.movementMq` from designer §4.8.1; battle only applies dump, dampener and `× scale.movement`. Placeholder `idealSpeed = 6 + battleSpeedBonus` is a designer [NEW] number. |
| Empty maneuver slot cap | **Withdrawn.** Empty slots use travel engines, uncapped. |
| Maneuver initiative | Already in `DesignSpec.initiative` (`initiativeBonus`); battle does not add it again |
| Exact armour damage | default (Stars! 1/512 optional) |
| Plan limits | 32 plans; 8 target selectors; 16 overrides; 8 retreat conditions; 16 rules |
| Derived "screen" role | ship cost < 15% of own side's average ship cost |
| Outnumbered default | ratio 3.0 |
| Deployment zone | 5×5; screen +2 toward enemy, rear −2, flank ±2 |
| Station-keeping weight | 0.5 × average volley |
| Seed derivation | FNV-1a 32 of `gameSeed:year:locationId` |
| Sandbox | 25 seeds default, 500 max |
| Viewer | 400 ms per phase; 26 px cells (20 px minimum); 1180 px column; 360 px side panel |
| Built-in plans other than Default | reconstructed (§10.1) |
| Perf budgets | 25 × (2×20 tokens) < 2 s; 256 tokens < 500 ms |
