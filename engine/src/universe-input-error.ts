/**
 * A size or seed that the universe contract does not allow.
 * `reason` is the same token the server puts on the error document.
 */
export class UniverseInputError extends Error {
  readonly reason: "sizeUnknown" | "seedInvalid" | "playersInvalid" | "bodyInvalid";

  /**
   * @param reason `sizeUnknown` when the name is not a map size.
   * `seedInvalid` when the seed is not a whole number from 0 through 4294967295.
   * `playersInvalid` when the player count is not a whole number from 1 through that size's cap.
   */
  constructor(reason: "sizeUnknown" | "seedInvalid" | "playersInvalid" | "bodyInvalid") {
    super(reason);
    this.name = "UniverseInputError";
    this.reason = reason;
  }
}
