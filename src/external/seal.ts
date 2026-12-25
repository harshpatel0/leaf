import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';

import { ACCESS_KEY } from '@/external/address';

/**
 * Access keys: what's said to a server that gave you one is encrypted both ways with it (AES-256-GCM), and the key itself is
 * never sent. Only someone with the key can make a question or an answer that opens, so it's also how each knows the other.
 * docs/EXTERNAL_CARDS.md, "Access keys", has the exact bytes; the kits in tools/card-kits do the other half.
 */
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

/** Sent as it is, so the server knows which key to try. */
export const KEY_HEADER = 'Leaf-Key';

const utf8 = (text: string) => new TextEncoder().encode(text);

/** What an answer has to have been made for: this one question. An old answer, or a question sent back, won't open. */
function answerTo(nonce: Uint8Array): Uint8Array {
  const label = utf8('leaf1 answer ');
  const all = new Uint8Array(label.length + nonce.length);
  all.set(label);
  all.set(nonce, label.length);
  return all;
}

export interface Sealed {
  keyId: string;
  body: Uint8Array;
  /** Reads the answer to it. Throws if that wasn't made with the same key, for this question. */
  open: (answer: Uint8Array) => Promise<Uint8Array>;
}

/** `to`: the address under the server's own ("water/ataglance"), sealed in with the time so neither can be changed on the way. */
export async function seal(key: string, to: string, request: object): Promise<Sealed> {
  const [, keyId, secret] = ACCESS_KEY.exec(key) ?? [];
  if (!secret) throw new Error('That isn’t an access key.');
  const aes = await AESEncryptionKey.import(`${secret.replace(/-/g, '+').replace(/_/g, '/')}=`, 'base64');
  const sealed = await aesEncryptAsync(utf8(JSON.stringify({ ...request, to, time: Date.now() })), aes, {
    nonce: { length: NONCE_BYTES },
    tagLength: TAG_BYTES,
    additionalData: utf8('leaf1 request'),
  });
  const body = await sealed.combined();
  const nonce = body.slice(0, NONCE_BYTES);
  return {
    keyId,
    body,
    open: (answer) => aesDecryptAsync(AESSealedData.fromCombined(answer, { ivLength: NONCE_BYTES, tagLength: TAG_BYTES }), aes, { output: 'bytes', additionalData: answerTo(nonce) }),
  };
}
