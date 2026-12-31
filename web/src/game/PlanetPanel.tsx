import { useEffect, useState } from "react";
import type { PlanetState, PlayerView } from "@jason-stars/contracts";
import { GameSession } from "./GameSession";
import { queueEtaText, queueLabel } from "./production";

type OwnedPlanet = PlanetState & { owned: true };

export function PlanetPanel(props: {
  gameId: string;
  view: PlayerView;
  planet: OwnedPlanet;
  submitted: boolean;
  onChanged: () => Promise<void>;
  onChangeProduction: () => void;
}) {
  const { planet, view } = props;
  const [eta, setEta] = useState(queueEtaText(planet.queue.length, null));

  useEffect(() => {
    let cancelled = false;
    void new GameSession(props.gameId).estimateProduction(planet.id).then((estimate) => {
      if (!cancelled) setEta(queueEtaText(planet.queue.length, estimate));
    }).catch(() => {
      if (!cancelled) setEta(queueEtaText(planet.queue.length, null));
    });
    return () => {
      cancelled = true;
    };
  }, [props.gameId, planet.id, planet.queue, view.draft.draftVersion]);

  return (
    <section className="planet-panel" aria-label="Planet">
      <h2>{planet.name} orders</h2>
      <p className="planet-eta">{eta}</p>
      <h3 id="production-queue" tabIndex={-1}>Production queue</h3>
      {planet.queue.length === 0 ? <p>The queue is empty.</p> : (
        <ol className="planet-queue planet-queue-summary">
          {planet.queue.map((item, index) => (
            <li key={`${item.kind}-${index}`}>{queueLabel(item, view.designs.own)}</li>
          ))}
        </ol>
      )}
      <p>{planet.leftoverToResearch ? "Leftover resources go to research." : "Leftover resources stay on the planet."}</p>
      <button type="button" title="Change production (q)" onClick={props.onChangeProduction}>Change production</button>
    </section>
  );
}
