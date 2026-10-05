/** A language the card offers. `name` is what kaikki.org calls it; `roman`: written in another script, so entries carry a Latin-letter spelling. */
export interface DictLanguage {
  name: string;
  label: string;
  roman?: boolean;
}

export const LANGUAGES: DictLanguage[] = [
  { name: 'Swahili', label: 'Swahili' },
  { name: 'Zulu', label: 'Zulu' },
  { name: 'Afrikaans', label: 'Afrikaans' },
  { name: 'Spanish', label: 'Spanish' },
  { name: 'French', label: 'French' },
  { name: 'German', label: 'German' },
  { name: 'Italian', label: 'Italian' },
  { name: 'Portuguese', label: 'Portuguese' },
  { name: 'Dutch', label: 'Dutch' },
  { name: 'Indonesian', label: 'Indonesian' },
  { name: 'Turkish', label: 'Turkish' },
  { name: 'Polish', label: 'Polish' },
  { name: 'Latin', label: 'Latin' },
  { name: 'Arabic', label: 'Arabic', roman: true },
  { name: 'Russian', label: 'Russian', roman: true },
  { name: 'Greek', label: 'Greek', roman: true },
  { name: 'Hebrew', label: 'Hebrew', roman: true },
  { name: 'Hindi', label: 'Hindi', roman: true },
  { name: 'Japanese', label: 'Japanese', roman: true },
  { name: 'Korean', label: 'Korean', roman: true },
  { name: 'Mandarin', label: 'Chinese (Mandarin)', roman: true },
  { name: 'Thai', label: 'Thai', roman: true },
];

export const labelOf = (name: string) => LANGUAGES.find((l) => l.name === name)?.label ?? name;

/** The language a piece of text names ("swahili", "chinese", "mandarin"), as kaikki's name for it; null when it names none. No imports, so the assistant's text matching can use it. */
export function languageNamed(text: string): string | null {
  const t = text.trim().toLowerCase();
  if (t === 'chinese') return 'Mandarin';
  return LANGUAGES.find((l) => l.name.toLowerCase() === t || l.label.toLowerCase() === t)?.name ?? null;
}

