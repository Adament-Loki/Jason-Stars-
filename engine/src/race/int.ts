/** Floor division (Python //): toward -infinity. Arguments must be integers. */
export function floorDiv(n: number, d: number): number {
  const nn = BigInt(n);
  const dd = BigInt(d);
  const q = nn / dd;
  const r = nn % dd;
  if (r !== 0n && (nn < 0n) !== (dd < 0n)) return Number(q - 1n);
  return Number(q);
}

/** Integer division toward zero. Arguments must be integers. */
export function truncDiv(n: number, d: number): number {
  return Number(BigInt(n) / BigInt(d));
}

/** trunc(x + 0.5) for x >= 0, trunc(x - 0.5) for x < 0. */
export function roundHalfAway(x: number): number {
  return x >= 0 ? Math.trunc(x + 0.5) : Math.trunc(x - 0.5);
}
