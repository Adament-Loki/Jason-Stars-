# Random universe events

Step R1 adds the rate settings only. No hazard, wormhole, or turn effect is applied yet. A generate request that omits `events` is unchanged. A request that includes `events` is validated and then ignored by the generator until placement exists.

ASSUMPTION: Asteroid fields deal 0.8 times the per-hit damage of a standard minefield, with the same hit chance. Both factors live in events.config.json.

ASSUMPTION: An ionic nebula halves every combatant's shields, including starbases, and counts cloak as 0 for detection only.

ASSUMPTION: A methane cloud disables torpedo-kind slots. Beams, sappers, and gatlings still fire. A torpedo-only ship is unarmed there.

ASSUMPTION: An asteroid collision keeps a one-turn warning and cannot be deflected. It kills 5 to 20 percent of colonists (none for an AR race). Factories, mines, and defences each lose their own 5 to 10 percent. Each mineral gains 1,000 to 3,000 kT and 15 to 30 concentration, clamped at 100.

ASSUMPTION: Hazard counts and lifetimes are the events.config.json table. Hazards are fixed circles. A hazard that appears mid-game becomes active the next year and stays quiet until scanned.

ASSUMPTION: Artifact chance on first colonization is Off 0, Low 10 percent, Medium 15 percent, High 20 percent. The reward is the greater of 10 percent of the next level's cost and 500 points, banked as research progress.

ASSUMPTION: Mineral discovery rolls per owned planet. Concentration stays capped at 100, so a rich planet gains surface minerals only.

ASSUMPTION: Mystery Traders stay visible to everyone and scale with the rate. A gifted part still needs its tech levels before a design can use it.

ASSUMPTION: Every kind defaults to Medium. The rates are fixed when the game starts.

ASSUMPTION: Comet strike and planetary change stay selectable. The old any-planet mineral deposit is replaced by mineral discovery.

ASSUMPTION: Wormhole pairs can open and collapse during the game. Jump, jiggle, and degrade stay with movement.

ASSUMPTION: The Mystery Trader message names between mtSpawned and mtAlreadyRewarded are not in this repo yet, so the message union lists those two ends until that section is present.

ASSUMPTION: Initial hazards and wormhole pairs are placed at year 2400 on their own streams, so planet positions stay the same. A site that fails 50 tries is skipped.

ASSUMPTION: Step 31 ionicCloakScan is unwired. Cloak detection is cloakDetectionWithIonic until a scan step exists. A battle with no environment is unchanged.

## What is in the repo

Settings, placement, asteroid crossings, ionic shields, methane torpedoes, wormhole collapse and spawn, collision, mineral discovery, artifacts, Mystery Trader spawn rolls, comet and planetary chances, the map layers, and the route estimates are pure functions or battle changes. The year-by-year hooks stay unwired. There is no turn pipeline, so a 100-year soak is not run here. `engine/test/golden/events-year-2410.json` locks one seeded snapshot of those pure functions.

ASSUMPTION: A 100-year game soak waits until generateTurn exists. The golden covers the pure rolls only.

No open questions. The defaults above are the ones this work records.
