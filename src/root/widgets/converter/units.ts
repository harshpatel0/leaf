/** Unit conversion tables for the Converter card. Currency comes from Frankfurter (see rates.ts). */

export type ConverterCategory = 'currency' | 'length' | 'mass' | 'temperature' | 'volume' | 'speed' | 'area' | 'data' | 'time' | 'pressure' | 'energy' | 'power' | 'angle';

export const CATEGORY_LABEL: Record<ConverterCategory, string> = {
  currency: 'Currency',
  length: 'Length',
  mass: 'Weight',
  temperature: 'Temperature',
  volume: 'Volume',
  speed: 'Speed',
  area: 'Area',
  data: 'Data',
  time: 'Time',
  pressure: 'Pressure',
  energy: 'Energy',
  power: 'Power',
  angle: 'Angle',
};

export const CATEGORY_ORDER: ConverterCategory[] = ['currency', 'length', 'mass', 'temperature', 'volume', 'speed', 'area', 'data', 'time', 'pressure', 'energy', 'power', 'angle'];

export interface Unit {
  id: string;
  label: string;
  /** Factor to the category's base unit (ignored for temperature). */
  factor: number;
}

export const UNITS: Record<Exclude<ConverterCategory, 'currency'>, Unit[]> = {
  length: [
    { id: 'um', label: 'Micrometres', factor: 1e-6 },
    { id: 'mm', label: 'Millimetres', factor: 0.001 },
    { id: 'cm', label: 'Centimetres', factor: 0.01 },
    { id: 'm', label: 'Metres', factor: 1 },
    { id: 'km', label: 'Kilometres', factor: 1000 },
    { id: 'in', label: 'Inches', factor: 0.0254 },
    { id: 'ft', label: 'Feet', factor: 0.3048 },
    { id: 'yd', label: 'Yards', factor: 0.9144 },
    { id: 'mi', label: 'Miles', factor: 1609.344 },
    { id: 'nmi', label: 'Nautical miles', factor: 1852 },
    { id: 'ly', label: 'Light years', factor: 9.4607304725808e15 },
  ],
  mass: [
    { id: 'mg', label: 'Milligrams', factor: 1e-6 },
    { id: 'g', label: 'Grams', factor: 0.001 },
    { id: 'kg', label: 'Kilograms', factor: 1 },
    { id: 't', label: 'Tonnes', factor: 1000 },
    { id: 'oz', label: 'Ounces', factor: 0.028349523125 },
    { id: 'lb', label: 'Pounds', factor: 0.45359237 },
    { id: 'st', label: 'Stone', factor: 6.35029318 },
    { id: 'ct', label: 'Carats', factor: 0.0002 },
    { id: 'ton', label: 'US tons', factor: 907.18474 },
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
    { id: 'cl', label: 'Centilitres', factor: 0.01 },
    { id: 'dl', label: 'Decilitres', factor: 0.1 },
    { id: 'm3', label: 'Cubic metres', factor: 1000 },
    { id: 'pt', label: 'Pints (US)', factor: 0.473176 },
    { id: 'qt', label: 'Quarts (US)', factor: 0.946353 },
    { id: 'imppt', label: 'Pints (UK)', factor: 0.568261 },
    { id: 'schooner', label: 'Schooners (AU)', factor: 0.425 },
    { id: 'middy', label: 'Middies (WA)', factor: 0.285 },
    { id: 'impgal', label: 'Gallons (UK)', factor: 4.54609 },
  ],
  speed: [
    { id: 'kmh', label: 'km/h', factor: 1 / 3.6 },
    { id: 'ms', label: 'm/s', factor: 1 },
    { id: 'mph', label: 'mph', factor: 0.44704 },
    { id: 'kn', label: 'Knots', factor: 0.514444 },
    { id: 'fts', label: 'ft/s', factor: 0.3048 },
    { id: 'mach', label: 'Mach', factor: 340.29 },
  ],
  area: [
    { id: 'm2', label: 'Square metres', factor: 1 },
    { id: 'km2', label: 'Square kilometres', factor: 1e6 },
    { id: 'ha', label: 'Hectares', factor: 1e4 },
    { id: 'ft2', label: 'Square feet', factor: 0.09290304 },
    { id: 'ac', label: 'Acres', factor: 4046.8564224 },
    { id: 'cm2', label: 'Square centimetres', factor: 1e-4 },
    { id: 'in2', label: 'Square inches', factor: 0.00064516 },
    { id: 'yd2', label: 'Square yards', factor: 0.83612736 },
    { id: 'mi2', label: 'Square miles', factor: 2589988.110336 },
  ],
  data: [
    { id: 'bit', label: 'Bits', factor: 0.125 },
    { id: 'byte', label: 'Bytes', factor: 1 },
    { id: 'kb', label: 'Kilobytes', factor: 1e3 },
    { id: 'mb', label: 'Megabytes', factor: 1e6 },
    { id: 'gb', label: 'Gigabytes', factor: 1e9 },
    { id: 'tb', label: 'Terabytes', factor: 1e12 },
    { id: 'pb', label: 'Petabytes', factor: 1e15 },
    { id: 'kib', label: 'Kibibytes', factor: 1024 },
    { id: 'mib', label: 'Mebibytes', factor: 1024 ** 2 },
    { id: 'gib', label: 'Gibibytes', factor: 1024 ** 3 },
    { id: 'tib', label: 'Tebibytes', factor: 1024 ** 4 },
  ],
  time: [
    { id: 'msec', label: 'Milliseconds', factor: 0.001 },
    { id: 's', label: 'Seconds', factor: 1 },
    { id: 'min', label: 'Minutes', factor: 60 },
    { id: 'h', label: 'Hours', factor: 3600 },
    { id: 'd', label: 'Days', factor: 86400 },
    { id: 'wk', label: 'Weeks', factor: 604800 },
    { id: 'mo', label: 'Months', factor: 2629800 },
    { id: 'yr', label: 'Years', factor: 31557600 },
  ],
  pressure: [
    { id: 'pa', label: 'Pascals', factor: 1 },
    { id: 'hpa', label: 'Hectopascals', factor: 100 },
    { id: 'kpa', label: 'Kilopascals', factor: 1000 },
    { id: 'bar', label: 'Bar', factor: 1e5 },
    { id: 'psi', label: 'PSI', factor: 6894.757 },
    { id: 'atm', label: 'Atmospheres', factor: 101325 },
    { id: 'mmhg', label: 'mmHg', factor: 133.322 },
  ],
  energy: [
    { id: 'j', label: 'Joules', factor: 1 },
    { id: 'kj', label: 'Kilojoules', factor: 1000 },
    { id: 'cal', label: 'Calories', factor: 4.184 },
    { id: 'kcal', label: 'Kilocalories', factor: 4184 },
    { id: 'wh', label: 'Watt hours', factor: 3600 },
    { id: 'kwh', label: 'Kilowatt hours', factor: 3.6e6 },
    { id: 'btu', label: 'BTU', factor: 1055.056 },
  ],
  power: [
    { id: 'w', label: 'Watts', factor: 1 },
    { id: 'kw', label: 'Kilowatts', factor: 1000 },
    { id: 'mw', label: 'Megawatts', factor: 1e6 },
    { id: 'hp', label: 'Horsepower', factor: 745.69987 },
  ],
  angle: [
    { id: 'deg', label: 'Degrees', factor: 1 },
    { id: 'rad', label: 'Radians', factor: 180 / Math.PI },
    { id: 'grad', label: 'Gradians', factor: 0.9 },
    { id: 'turn', label: 'Turns', factor: 360 },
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
  data: ['gb', 'mb'],
  time: ['h', 'min'],
  pressure: ['kpa', 'psi'],
  energy: ['kcal', 'kj'],
  power: ['kw', 'hp'],
  angle: ['deg', 'rad'],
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
