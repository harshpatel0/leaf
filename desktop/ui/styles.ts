/** What a page needs for Leaf's own parts to look right in it. */
const style = document.createElement('style');
style.textContent = `
  /* Leaf paints a button's background as an absolutely placed layer. On Android what comes later is on top; in CSS a
     placed layer covers whatever isn't placed too. */
  svg, input, textarea, img { position: relative; }
  input, textarea { outline: none; }
  /* A browser makes every field about 20 letters wide; Android fits it to what's in it (the timer's hours, minutes, seconds). */
  input[maxlength="2"] { width: 2.5ch; }
  ::placeholder { opacity: 1; }
  /* Set in App.tsx. */
  ::selection { background-color: var(--accent); color: var(--accent-ink); }
  * { scrollbar-width: thin; scrollbar-color: #8886 transparent; }
`;
document.head.append(style);

export {};
