// Copyright (c) 2026 Harsh Patel. MIT licence: ../LICENSE
/**
 * The web page where a person signs in to the service, since Leaf has no password field and a card must never ask for one.
 * The card shows a link with a one-time ticket in it, which says whose account it is. Only https: Leaf opens no other links.
 * For OAuth, redirect to the service from here, keep the ticket in `state`, and save the credential in the callback.
 */
import { connect } from './accounts';
import { SERVICE, signIn } from './service';

/** The https address people reach this server at. Without it there are no links: use `bun starter/admin.ts connect`. */
const PUBLIC_URL = process.env.PUBLIC_URL?.replace(/\/+$/, '');
const TEN_MINUTES = 10 * 60_000;
const tickets = new Map<string, { person: string; until: number }>();

export function connectLink(person: string): string | null {
  if (!PUBLIC_URL?.startsWith('https://')) return null;
  for (const [ticket, held] of tickets) if (held.until < Date.now()) tickets.delete(ticket);
  // The same link until it's used or runs out, so a card that's redrawn doesn't keep changing it.
  let ticket = [...tickets].find(([, held]) => held.person === person)?.[0];
  if (!ticket) tickets.set((ticket = crypto.randomUUID()), { person, until: Date.now() + TEN_MINUTES });
  return `${PUBLIC_URL}/connect?ticket=${ticket}`;
}

const html = (body: string, status = 200) =>
  new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Connect ${SERVICE}</title><body style="font-family:sans-serif;max-width:24rem;margin:2rem auto;padding:0 1rem">${body}`, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });

export async function connectPage(request: Request): Promise<Response> {
  const ticket = new URL(request.url).searchParams.get('ticket') ?? '';
  const held = tickets.get(ticket);
  if (!held || held.until < Date.now()) return html('<p>This link has run out. Get a new one from the card.</p>', 410);
  const form = (problem: string) => html(`<h1>Connect ${SERVICE}</h1><p>For ${held.person}. ${problem}</p><form method="post"><p><input type="password" name="token" placeholder="Your API token" required autocomplete="off"><p><button>Connect</button></form>`);
  if (request.method !== 'POST') return form('');
  const credential = await signIn(String((await request.formData()).get('token') ?? ''));
  if (!credential) return form('The service didn’t take that.');
  tickets.delete(ticket);
  connect(held.person, credential);
  return html('<p>Connected. Go back to Leaf and refresh the card.</p>');
}
