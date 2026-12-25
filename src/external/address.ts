/** The address of a server of cards, checked: what to ask, or why it can't be. */
export function checkAddress(typed: string): { url: string; problem: null } | { url: null; problem: string } {
  const text = typed.trim();
  const no = (problem: string) => ({ url: null, problem });
  if (!text) return no('Type the address of a server.');
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return no('That isn’t an address.');
  }
  // Release builds of Leaf can't make plain http requests at all, so there's no point trying one.
  if (url.protocol === 'http:') return no('Only https addresses work for now.');
  if (url.protocol !== 'https:' || !url.hostname) return no('That isn’t a web address.');
  if (url.username || url.password) return no('An address can’t have a name or password in it.');
  url.hash = '';
  return { url: url.href, problem: null };
}

/** The server's name as it's always shown on its cards, port included when it's an unusual one. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
