/** Minutes → "14min" / "1h 21min", matching Ratio's usage-time readout. */
export function formatDurationMinutes(totalMinutes: number): string {
  const minutes = Math.round(totalMinutes);
  if (minutes < 1) return '';
  if (minutes < 60) return `${minutes}min`;

  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder === 0 ? `${hours}h` : `${hours}h ${remainder}min`;
}
