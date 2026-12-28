// Copyright (c) 2026 Harsh Patel. MIT licence: ../LICENSE
/** A card where everyone sees their own account. `bun starter/server.ts`, after `bun starter/admin.ts add <name>`. */
import { button, card, Cards, item, link, list, storedItem, text, type Ask } from '../leafcards';
import { connect, credentialOf, keyOf } from './accounts';
import { connectLink, connectPage } from './connect';
import { finish, SERVICE, SignedOut, tasks } from './service';

function signedOut(person: string) {
  const url = connectLink(person);
  return card(
    { summary: `Connect ${SERVICE}`, refreshAfter: 60 },
    text(`Connect your ${SERVICE} account to see it here.`),
    url ? link('Connect', url) : text('Ask whoever runs this server to connect it.', { tone: 'muted' }),
  );
}

async function draw(ask: Ask) {
  const person = ask.person!;
  const credential = credentialOf(person);
  if (!credential) return signedOut(person);
  try {
    if (ask.action === 'disconnect') {
      connect(person, null);
      return signedOut(person);
    }
    if (ask.action === 'done') await finish(credential, String(ask.value));
    const mine = await tasks(credential);
    const summary = `${mine.length} to do`;
    const rows = list(...mine.map((task) => item(task.title, { action: 'done', value: task.id, checked: false })));
    return card({
      summary,
      refreshAfter: 900,
      pinned: text(summary),
      collapsed: text(summary),
      expanded: [mine.length ? rows : text('All done'), button('Disconnect', 'disconnect', { kind: 'plain', confirm: `Disconnect ${SERVICE}?` })],
    });
  } catch (problem) {
    if (!(problem instanceof SignedOut)) throw problem;
    connect(person, null);
    return signedOut(person);
  }
}

export const cards = new Cards(SERVICE, { keys: keyOf }).card(
  'tasks',
  {
    title: 'Tasks',
    icon: 'check',
    stored: (ask) => {
      if (ask.clear.includes('account')) connect(ask.person!, null);
      return [credentialOf(ask.person!) ? storedItem('account', `Your ${SERVICE} sign-in`, 'Kept on the card server') : null];
    },
  },
  draw,
);

export const answer = (request: Request) => (new URL(request.url).pathname === '/connect' ? connectPage(request) : cards.fetch(request));

if (import.meta.main) Bun.serve({ hostname: process.env.HOST ?? 'localhost', port: Number(process.env.PORT ?? 18081), fetch: answer });
