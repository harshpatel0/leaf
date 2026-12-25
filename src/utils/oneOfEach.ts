/** A notification's buttons, each once: many apps list the same ones again for watches. */
export function oneOfEach<T extends { title: string }>(actions: T[]): T[] {
  const name = ({ title }: T) => title.trim().toLowerCase();
  return actions.filter((action, i) => actions.findIndex((other) => name(other) === name(action)) === i);
}
