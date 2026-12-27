/** Where an update you asked for has got to: Android has to be told Leaf may install it, it's waiting until you're in another app, or Android wants to ask you first. */
export type UpdateStep = 'allow' | 'waiting' | 'asks' | null;

export interface UpdateGlance {
  title: string;
  text: string;
  pressLabel: string;
  progress?: number;
  /** One swiped away stays away while it downloads. */
  sig?: string;
  /** Opens What's new rather than the update. */
  news?: true;
}

const NEWS_FOR_MS = 3 * 24 * 3600_000;

/** What At a Glance says about updates. This is the only place Leaf brings them up. */
export function updateGlance(u: {
  newer: string | null;
  getting: number | null;
  step: UpdateStep;
  /** Why the last try didn't work. */
  said: string | null;
  /** The one that just went in. */
  have: { version: string; at: number } | null;
  now: number;
}): UpdateGlance | null {
  if (u.newer) {
    if (u.getting !== null) return { title: `Getting Leaf ${u.newer}`, text: 'Carry on, it’s in the background', pressLabel: 'Show', progress: u.getting, sig: `getting ${u.newer}` };
    if (u.step === 'waiting') return { title: `Leaf ${u.newer} is ready`, text: 'It goes in while you’re in another app', pressLabel: 'Show' };
    if (u.step === 'asks') return { title: `Leaf ${u.newer} is ready`, text: 'Tap to finish updating', pressLabel: 'Finish' };
    return { title: `Leaf ${u.newer} is out`, text: u.said ?? 'Tap to update', pressLabel: 'Update' };
  }
  if (u.have && u.now - u.have.at < NEWS_FOR_MS) return { title: `You have Leaf ${u.have.version}`, text: 'Tap for what’s new', pressLabel: 'What’s new', news: true };
  return null;
}
