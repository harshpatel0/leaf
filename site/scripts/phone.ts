/** The phone in the page: a frame with Leaf in it (site/leaf), which takes a moment to arrive. */
import type { Tour } from '../leaf/phone/tour';

import { $, nearby } from './page';

export const phone = $('#phone');
const frame = $<HTMLIFrameElement>('iframe', phone);

nearby(phone.parentElement!, (near) => (frame.style.visibility = near ? '' : 'hidden'));

/** So its height is this. */
export const fit = (height: number): void => phone.style.setProperty('--size', String(Math.min(height / 892, 1.15)));

/** Once the page itself is there. With `whole`, it's the screen it's on, not a picture of a phone. */
export async function open(whole = false): Promise<Tour> {
  if (document.readyState !== 'complete') await new Promise((done) => addEventListener('load', done, { once: true }));
  return new Promise((done) => {
    addEventListener('message', ({ source, data }) => {
      if (source !== frame.contentWindow || data !== 'leaf') return;
      phone.classList.add('on');
      done((frame.contentWindow as unknown as { leaf: Tour }).leaf);
    });
    frame.src = frame.dataset.src! + (whole ? '?whole' : '');
  });
}
