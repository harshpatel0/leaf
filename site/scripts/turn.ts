/** Which way one page moves to the next. In the head, and not a module, as it has to be there before the page is first drawn. */
{
  /** In a row, as they are along the bar. Any other page fades in. */
  const ROW = ['', 'try/', 'cardkit/', 'download/', 'privacy/'];
  const base = new URL('.', (document.currentScript as HTMLScriptElement).src).pathname;
  const place = (address?: string | null) => (address ? ROW.indexOf(new URL(address).pathname.slice(base.length)) : -1);
  addEventListener('pagereveal', ({ viewTransition }) => {
    const { from, entry } = window.navigation?.activation ?? {};
    const [was, is] = [place(from?.url), place(entry?.url)];
    if (viewTransition && was >= 0 && is >= 0 && was !== is) viewTransition.types.add(is > was ? 'on' : 'back');
  });
}
