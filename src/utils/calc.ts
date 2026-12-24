/**
 * A tiny calculator engine: + − × ÷ and %, decimals, brackets, standard precedence.
 * Hand-written (no eval). `%` is "percent of": 50 + 10% = 55, 200 × 5% = 10.
 */

type Token = { kind: 'num'; value: number } | { kind: 'op'; op: '+' | '−' | '×' | '÷' } | { kind: 'pct' };

/** Where the bracket opened at `open` closes, or -1. */
function closing(expr: string, open: number): number {
  let depth = 0;
  for (let i = open; i < expr.length; i++) {
    if (expr[i] === '(') depth++;
    else if (expr[i] === ')' && --depth === 0) return i;
  }
  return -1;
}

/** "2(3 + 4)": a bracket right after a number (or another bracket) multiplies it. */
function timesIfTouching(tokens: Token[]) {
  const last = tokens[tokens.length - 1];
  if (last && last.kind !== 'op') tokens.push({ kind: 'op', op: '×' });
}

function tokenize(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (ch === ' ') {
      i++;
      continue;
    }
    // A leading minus, or one right after an operator, belongs to the number.
    const unaryMinus = ch === '−' && (tokens.length === 0 || tokens[tokens.length - 1].kind === 'op');
    const open = unaryMinus ? i + 1 : i;
    if (expr[open] === '(') {
      // A bracket is worked out on its own and becomes a number.
      const close = closing(expr, open);
      const value = close < 0 ? null : evaluate(expr.slice(open + 1, close));
      if (value === null) return null;
      timesIfTouching(tokens);
      tokens.push({ kind: 'num', value: unaryMinus ? -value : value });
      i = close + 1;
    } else if (/[0-9.]/.test(ch) || unaryMinus) {
      let j = unaryMinus ? i + 1 : i;
      while (j < expr.length && /[0-9.]/.test(expr[j])) j++;
      const text = expr.slice(unaryMinus ? i + 1 : i, j);
      if (!text || text === '.' || text.split('.').length > 2) return null;
      if (expr[i - 1] === ')') timesIfTouching(tokens);
      tokens.push({ kind: 'num', value: (unaryMinus ? -1 : 1) * parseFloat(text) });
      i = j;
    } else if (ch === '+' || ch === '−' || ch === '×' || ch === '÷') {
      tokens.push({ kind: 'op', op: ch });
      i++;
    } else if (ch === '%') {
      tokens.push({ kind: 'pct' });
      i++;
    } else {
      return null;
    }
  }
  return tokens;
}

/** Evaluates, or returns null for an incomplete / invalid expression (e.g. "5 +"). */
export function evaluate(expr: string): number | null {
  const tokens = tokenize(expr);
  if (!tokens || tokens.length === 0) return null;

  // Resolve % against the running left-hand value of an additive term.
  const terms: number[] = [];
  const ops: ('+' | '−')[] = [];
  let current: number | null = null;
  let pendingMul: '×' | '÷' | null = null;

  const additiveBase = () => {
    // Value of everything before the current term, for "a + b%".
    let total = terms[0] ?? 0;
    for (let k = 1; k < terms.length; k++) total = ops[k - 1] === '+' ? total + terms[k] : total - terms[k];
    return total;
  };

  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    if (t.kind === 'num') {
      let value = t.value;
      if (tokens[k + 1]?.kind === 'pct') {
        value = pendingMul || terms.length === 0 ? value / 100 : (additiveBase() * value) / 100;
        k++;
      }
      if (current === null) current = value;
      else if (pendingMul === '×') current *= value;
      else if (pendingMul === '÷') current = value === 0 ? NaN : current / value;
      else return null;
      pendingMul = null;
    } else if (t.kind === 'op') {
      if (current === null) return null;
      if (t.op === '×' || t.op === '÷') {
        if (pendingMul) return null;
        pendingMul = t.op;
      } else {
        if (pendingMul) return null;
        terms.push(current);
        ops.push(t.op);
        current = null;
      }
    } else {
      return null;
    }
  }
  if (current === null || pendingMul) return null;
  terms.push(current);
  let total = terms[0];
  for (let k = 1; k < terms.length; k++) total = ops[k - 1] === '+' ? total + terms[k] : total - terms[k];
  return Number.isFinite(total) ? total : null;
}

/** Up to 10 significant digits, no float noise (0.1 + 0.2 → 0.3). */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return 'Error';
  const rounded = parseFloat(value.toPrecision(10));
  if (Math.abs(rounded) >= 1e12 || (Math.abs(rounded) < 1e-6 && rounded !== 0)) return rounded.toExponential(4);
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 8 }).replace(/-/g, '−');
}
