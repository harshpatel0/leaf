/** One word with letters, figures and signs in it is likely a password, so it isn't shown where others may see. */
export const looksSecret = (text: string) => /^\S{8,64}$/.test(text) && !/[/@]|\.\w{2,}$/.test(text) && /[a-z]/i.test(text) && /\d/.test(text) && /[^a-z\d]/i.test(text);
