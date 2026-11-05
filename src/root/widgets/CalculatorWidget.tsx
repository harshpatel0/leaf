import { Calculator, Delete } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import type { WidgetBodyProps, WidgetDefinition } from '@/root/types';
import { PressableSurface } from '@/ui/Surface';
import { evaluate, formatNumber } from '@/utils/calc';
import { haptics } from '@/utils/haptics';

interface CalculatorData {
  expr?: string;
  /** Last "=" result, shown when collapsed. */
  last?: string;
}

const OPS = ['+', '−', '×', '÷'];

const KEYS: string[][] = [
  ['C', '±', '%', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['0', '.', '⌫', '='],
];

/** Swap the sign of the last number in the expression. */
function toggleSign(expr: string): string {
  const match = /(^|[+−×÷])(−?)([0-9.]*)$/.exec(expr);
  if (!match) return expr;
  const [whole, op, minus, digits] = match;
  const head = expr.slice(0, expr.length - whole.length);
  return `${head}${op}${minus ? '' : '−'}${digits}`;
}

/**
 * Calculator: expression on top with a live answer underneath, keypad below.
 * Collapsed, it shows the last result.
 */
function CalculatorBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as CalculatorData;
  const expr = data.expr ?? '';
  const colors = useColors();
  const fonts = useFontFamily();
  const preview = evaluate(expr);

  const press = (key: string) => {
    haptics.step();
    let next = expr;
    if (key === 'C') next = '';
    else if (key === '⌫') next = expr.slice(0, -1);
    else if (key === '±') next = toggleSign(expr);
    else if (key === '=') {
      if (preview === null) return;
      const result = formatNumber(preview).replace(/,/g, '');
      update({ expr: result, last: `${expr} = ${formatNumber(preview)}` });
      return;
    } else if (OPS.includes(key)) {
      // Replace a trailing operator instead of stacking two.
      if (expr === '' && key !== '−') return;
      next = OPS.includes(expr.slice(-1)) ? expr.slice(0, -1) + key : expr + key;
    } else if (key === '.') {
      const lastNumber = expr.split(/[+−×÷]/).pop() ?? '';
      if (lastNumber.includes('.')) return;
      next = expr + (lastNumber === '' ? '0.' : '.');
    } else {
      next = expr + key;
    }
    update({ expr: next });
  };

  if (!expanded && !fullscreen) {
    return (
      <View style={styles.gap}>
        {header}
        <Text style={[styles.collapsed, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {data.last ?? 'Tap to calculate'}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      {header}
      <View style={styles.display}>
        <Text
          style={[styles.expr, fullscreen && styles.exprFull, { color: colors.text, fontFamily: fonts.semibold }]}
          numberOfLines={2}
          adjustsFontSizeToFit
        >
          {expr || '0'}
        </Text>
        <Text style={[styles.preview, { color: colors.accentText, fontFamily: fonts.bold }]} numberOfLines={1}>
          {preview !== null && expr && !/^−?[0-9.]+$/.test(expr) ? `= ${formatNumber(preview)}` : ' '}
        </Text>
      </View>
      <View style={styles.pad}>
        {KEYS.map((row) => (
          <View key={row.join('')} style={styles.keyRow}>
            {row.map((key) => {
              const isOp = OPS.includes(key) || key === '=';
              return (
                <PressableSurface
                  key={key}
                  material={key === '=' ? 'accent' : 'inset'}
                  radius={18}
                  style={[styles.key, fullscreen && styles.keyFull]}
                  onPress={() => press(key)}
                >
                  {key === '⌫' ? (
                    <Delete size={20} color={colors.text} />
                  ) : (
                    <Text
                      style={[
                        styles.keyLabel,
                        {
                          color: key === '=' ? colors.accentInk : isOp ? colors.accentText : colors.text,
                          fontFamily: fonts.semibold,
                        },
                      ]}
                    >
                      {key}
                    </Text>
                  )}
                </PressableSurface>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

export const calculatorWidget: WidgetDefinition = {
  type: 'calculator',
  name: 'Calculator',
  Icon: Calculator,
  title: () => 'Calculator',
  Body: CalculatorBody,
  summary: (card: RootCard) => (card.data as CalculatorData).last ?? 'Calculator',
};

const styles = StyleSheet.create({
  gap: {
    gap: 12,
  },
  collapsed: {
    fontSize: 15,
  },
  display: {
    alignItems: 'flex-end',
    gap: 2,
  },
  expr: {
    fontSize: 32,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  exprFull: {
    fontSize: 48,
  },
  preview: {
    fontSize: 18,
    fontVariant: ['tabular-nums'],
  },
  pad: {
    gap: 8,
  },
  keyRow: {
    flexDirection: 'row',
    gap: 8,
  },
  key: {
    flex: 1,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyFull: {
    height: 72,
  },
  keyLabel: {
    fontSize: 20,
  },
});
