/** Unit conversion tables for the Converter card. Currency comes from Frankfurter (see rates.ts). */

export type ConverterCategory = 'currency' | 'length' | 'mass' | 'temperature' | 'volume' | 'speed' | 'area';

export const CATEGORY_LABEL: Record<ConverterCategory, string> = {
  currency: 'Currency',
  length: 'Length',
  mass: 'Weight',
  temperature: 'Temperature',
  volume: 'Volume',
  speed: 'Speed',
  area: 'Area',
};

export const CATEGORY_ORDER: ConverterCategory[] = ['currency', 'length', 'mass', 'temperature', 'volume', 'speed', 'area'];

export interface Unit {
  id: string;
  label: string;
  /** Factor to the category's base unit (ignored for temperature). */
  factor: number;
}

export const UNITS: Record<Exclude<ConverterCategory, 'currency'>, Unit[]> = {
  length: [
    { id: 'mm', label: 'Millimetres', factor: 0.001 },
    { id: 'cm', label: 'Centimetres', factor: 0.01 },
    { id: 'm', label: 'Metres', factor: 1 },
    { id: 'km', label: 'Kilometres', factor: 1000 },
    { id: 'in', label: 'Inches', factor: 0.0254 },
    { id: 'ft', label: 'Feet', factor: 0.3048 },
    { id: 'yd', label: 'Yards', factor: 0.9144 },
    { id: 'mi', label: 'Miles', factor: 1609.344 },
    { id: 'nmi', label: 'Nautical miles', factor: 1852 },
  ],
  mass: [
    { id: 'g', label: 'Grams', factor: 0.001 },
    { id: 'kg', label: 'Kilograms', factor: 1 },
    { id: 't', label: 'Tonnes', factor: 1000 },
    { id: 'oz', label: 'Ounces', factor: 0.028349523125 },
    { id: 'lb', label: 'Pounds', factor: 0.45359237 },
    { id: 'st', label: 'Stone', factor: 6.35029318 },
  ],
  temperature: [
    { id: 'c', label: 'Celsius', factor: 1 },
    { id: 'f', label: 'Fahrenheit', factor: 1 },
    { id: 'k', label: 'Kelvin', factor: 1 },
  ],
  volume: [
    { id: 'ml', label: 'Millilitres', factor: 0.001 },
    { id: 'l', label: 'Litres', factor: 1 },
    { id: 'tsp', label: 'Teaspoons', factor: 0.00492892 },
    { id: 'tbsp', label: 'Tablespoons', factor: 0.0147868 },
    { id: 'cup', label: 'Cups (US)', factor: 0.236588 },
    { id: 'floz', label: 'Fluid ounces (US)', factor: 0.0295735 },
    { id: 'gal', label: 'Gallons (US)', factor: 3.78541 },
  ],
  speed: [
    { id: 'kmh', label: 'km/h', factor: 1 / 3.6 },
    { id: 'ms', label: 'm/s', factor: 1 },
    { id: 'mph', label: 'mph', factor: 0.44704 },
    { id: 'kn', label: 'Knots', factor: 0.514444 },
  ],
  area: [
    { id: 'm2', label: 'Square metres', factor: 1 },
    { id: 'km2', label: 'Square kilometres', factor: 1e6 },
    { id: 'ha', label: 'Hectares', factor: 1e4 },
    { id: 'ft2', label: 'Square feet', factor: 0.09290304 },
    { id: 'ac', label: 'Acres', factor: 4046.8564224 },
  ],
};

export const DEFAULT_UNITS: Record<ConverterCategory, [string, string]> = {
  currency: ['AUD', 'USD'],
  length: ['km', 'mi'],
  mass: ['kg', 'lb'],
  temperature: ['c', 'f'],
  volume: ['l', 'gal'],
  speed: ['kmh', 'mph'],
  area: ['m2', 'ft2'],
};

function toCelsius(value: number, unit: string): number {
  if (unit === 'f') return ((value - 32) * 5) / 9;
  if (unit === 'k') return value - 273.15;
  return value;
}

function fromCelsius(value: number, unit: string): number {
  if (unit === 'f') return (value * 9) / 5 + 32;
  if (unit === 'k') return value + 273.15;
  return value;
}

/** Converts between two units of a (non-currency) category. */
export function convertUnits(category: Exclude<ConverterCategory, 'currency'>, value: number, from: string, to: string): number {
  if (category === 'temperature') return fromCelsius(toCelsius(value, from), to);
  const units = UNITS[category];
  const f = units.find((u) => u.id === from)?.factor ?? 1;
  const t = units.find((u) => u.id === to)?.factor ?? 1;
  return (value * f) / t;
}

export function unitLabel(category: ConverterCategory, id: string): string {
  if (category === 'currency') return id;
  return UNITS[category].find((u) => u.id === id)?.label ?? id;
}
