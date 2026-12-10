/** Temporarily withdrawn by the operator. Re-enabling requires a reviewed release. */
export const resellerSectorEnabled = false;

/** Route boundary only; legacy order cleanup and stock-reset maintenance remain. */
export function isResellerSectorApiPath(pathname: string): boolean {
  return pathname === "/resellers" || pathname.startsWith("/resellers/")
    || pathname === "/reseller" || pathname.startsWith("/reseller/")
    || /^\/sales\/[^/]+\/assign-reseller\/?$/.test(pathname);
}
