/** An app on the phone that offers cards. */
export interface CardApp {
  packageName: string;
  /** Its name, as Android gives it. */
  label: string;
  /** SHA-256 of the certificate it's signed with: who made it. */
  certificate: string;
}

/**
 * How asking an app went:
 * - `missing`: it isn't installed, or no longer offers cards.
 * - `changed`: it isn't signed by whoever signed the one that was trusted.
 * - `refused`: it wouldn't let Leaf in.
 * - `busy`: it still hasn't answered earlier questions.
 * - `big`: its answer is over the limit.
 * - `failed`: it crashed, or gave no answer.
 */
export interface AppAnswer {
  state: 'ok' | 'missing' | 'changed' | 'refused' | 'busy' | 'big' | 'failed';
  xml: string | null;
}

export type AppCardsModuleEvents = {
  /** An app says something is new. `path`: "parcels", "parcels/ataglance", or "" for its list of cards. */
  onCardsChanged: (change: { packageName: string; path: string }) => void;
};
