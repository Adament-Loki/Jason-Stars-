import type { Universe } from "@jason-stars/contracts";

/**
 * The committed universe for this process. There is no database in
 * this slice. A failed request does not replace the current universe.
 */
export class UniverseStore {
  private current: Universe | undefined;

  get(): Universe | undefined {
    return this.current;
  }

  commit(universe: Universe): void {
    this.current = universe;
  }
}
