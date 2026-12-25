const UNITS = ['KB', 'MB', 'GB', 'TB'];

/** As file managers say it: 640 KB, 3.2 MB. */
export function sizeText(bytes: number): string {
  let size = bytes / 1000;
  let unit = 0;
  while (size >= 999.5 && unit < UNITS.length - 1) {
    size /= 1000;
    unit++;
  }
  return `${unit === 0 ? Math.ceil(size) : size < 10 ? size.toFixed(1) : Math.round(size)} ${UNITS[unit]}`;
}
