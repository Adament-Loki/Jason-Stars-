/**
 * A size or seed that the universe contract does not allow.
 * `reason` is the same token the server puts on the error document.
 */
export class UniverseInputError extends Error {
  readonly reason: "sizeUnknown" | "seedInvalid";

  /**
   * @param reason `sizeUnknown` when the name is not a map size.
   * `seedInvalid` when the seed is not a whole number from 0 through 4294967295.
   */
  constructor(reason: "sizeUnknown" | "seedInvalid") {
    super(reason);
    this.name = "UniverseInputError";
    this.reason = reason;
  }
}
