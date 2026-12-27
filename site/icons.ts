/** Leaf's icons (Lucide's), as one SVG file the pages take theirs from: {{icon:droplet}}. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const FROM = join(ROOT, 'node_modules/lucide-react-native/dist/esm');

/** Lucide's list of its icons. Some have more than one name. */
const index = readFileSync(join(FROM, 'lucide-react-native.mjs'), 'utf8');

/** A card's name for each icon, and Lucide's (src/external/icons.ts). */
function names(): [string, string][] {
  const source = readFileSync(join(ROOT, 'src/external/icons.ts'), 'utf8');
  const list = /const ICONS[^{]*\{([\s\S]*?)\n\};/.exec(source)![1];
  return [...list.matchAll(/(?:'([\w-]+)'|(\w+)): (\w+),/g)].map(([, quoted, plain, component]) => [quoted ?? plain, component === 'MapIcon' ? 'Map' : component]);
}

/** Ones only the website uses. */
const more: [string, string][] = [['arrow-up-right', 'ArrowUpRight'], ['chevron-right', 'ChevronRight']];

function symbol(name: string, component: string): string {
  const file = new RegExp(`\\bas ${component}\\b[^\\n]* from '([^']+)'`).exec(index)?.[1];
  const data = file && /const __iconData = (\{[\s\S]*?\n\});/.exec(readFileSync(join(FROM, file), 'utf8'))?.[1];
  if (!data) throw new Error(`Couldn't read Lucide's ${component}`);
  // Only data: a list of tags and their attributes.
  const { node } = new Function(`return ${data}`)() as { node: [string, Record<string, string>][] };
  const inside = node.map(([tag, { key: _, ...attributes }]) => `<${tag}${Object.entries(attributes).map(([k, v]) => ` ${k}="${v}"`).join('')}/>`).join('');
  return `<symbol id="${name}" viewBox="0 0 24 24">${inside}</symbol>`;
}

export const icons = new Map([...names(), ...more].map(([name, component]) => [name, symbol(name, component)] as const));

export const sheet = () => `<svg xmlns="http://www.w3.org/2000/svg">\n<!-- Lucide, https://lucide.dev, ISC licence. -->\n${[...icons.values()].join('\n')}\n</svg>\n`;
