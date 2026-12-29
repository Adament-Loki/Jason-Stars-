import type { DesignContext } from "@jason-stars/contracts";
import { NEUTRAL_MODIFIERS } from "../../design/availability.js";
import { computeDesignSpec } from "../../design/spec.js";
import type { TurnContext } from "../context.js";
import { lrtsOf, prtOf } from "../race-rules.js";

/** Step 1 and the second compute at step 30. Specs are derived, not stored. */
export function computeSpecs(ctx: TurnContext): void {
  ctx.specs.clear();
  for (const design of [...ctx.state.designs].sort((left, right) => left.id.localeCompare(right.id))) {
    const player = ctx.state.players.find((item) => String(item.num) === design.empireId);
    if (!player) continue;
    const context: DesignContext = {
      techLevels: { ...player.research.level },
      prt: prtOf(player),
      lrts: lrtsOf(player),
      ownedMtParts: [...player.mtPartsOwned],
      raceModifiers: { ...NEUTRAL_MODIFIERS },
    };
    ctx.specs.set(design.id, computeDesignSpec(design, ctx.rules.registry, context, ctx.rules.designConfig));
  }
}
