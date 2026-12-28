const NAMES = ['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'process', 'require', 'java', 'Android'];

function answer(path, request) {
  const tapped = request.event && request.event.action;
  if (tapped === 'loop') for (;;) {}
  if (tapped === 'memory') {
    const all = [];
    for (;;) all.push(new Array(1e6).fill(all.length));
  }
  const lines = NAMES.map((name) => `<item trailing="${typeof globalThis[name] === 'undefined' ? 'no' : 'YES'}">${name}</item>`).join('');
  return `<card version="3" summary="What code can reach">
    <text style="title">What code can reach</text>
    <list>${lines}</list>
    <row>
      <button action="loop">Loop forever</button>
      <button action="memory">Use all the memory</button>
    </row>
  </card>`;
}
