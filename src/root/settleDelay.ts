/**
 * How long after Root settles (or a card opens) each widget waits before its first fetch,
 * so they don't all start in the same frame and stall the landing.
 */
export const SETTLE_DELAY = { traffic: 350, sports: 550, stocks: 750, remote: 300 } as const;
