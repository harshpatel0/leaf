const URL = 'https://api.open-meteo.com/v1/forecast?latitude=-31.95&longitude=115.86&current=temperature_2m';

function answer(path, request) {
  if (path !== 'weather') return;
  // First run: say what's needed. Leaf fetches it and runs this again.
  if (!request.fetched) return { fetch: [URL] };

  const reply = request.fetched[0];
  if (reply.status !== 200) return '<card version="3" status="error" message="Open-Meteo couldn’t be reached."/>';
  const degrees = Math.round(Number(JSON.parse(reply.body).current.temperature_2m));
  return `<card version="3" summary="${degrees}° in Perth" refreshAfter="1800">
    <text style="big">${degrees}°</text>
    <text tone="muted">Perth</text>
  </card>`;
}
