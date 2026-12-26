import { useEffect } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View, type TextStyle } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { DemoStage } from '@/showcase/DemoStage';
import type { DemoId } from '@/showcase/demos';
import { Radio, Sheet } from '@/ui/Sheet';
import { haptics } from '@/utils/haptics';

export interface SheetOption<T extends string> {
  value: T;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  /** Override the label's style - e.g. render each font option in its own font. */
  labelStyle?: TextStyle;
}

interface OptionSheetProps<T extends string> {
  visible: boolean;
  onClose: () => void;
  title: string;
  options: SheetOption<T>[];
  selected: T;
  onSelect: (value: T) => void;
  /** Extra content under the list (e.g. a follow-up action). */
  footer?: React.ReactNode;
  /** Shows what's chosen on a small phone above the list. The sheet then stays open, so you can try a few. */
  demo?: DemoId;
}

/** Single-choice list in a Sheet: icon, label (+ description), radio. Picking closes it. */
export function OptionSheet<T extends string>({
  visible,
  onClose,
  title,
  options,
  selected,
  onSelect,
  footer,
  demo,
}: OptionSheetProps<T>) {
  const colors = useColors();
  const fonts = useFontFamily();
  // Nothing to type here, and a keyboard left up (from searching settings) would push the list over the demo.
  useEffect(() => {
    if (visible) Keyboard.dismiss();
  }, [visible]);

  return (
    <Sheet visible={visible} onClose={onClose} title={title} above={demo ? (height) => <DemoStage demo={demo} height={height} /> : undefined}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
        {options.map((option) => (
          <Pressable
            key={option.value}
            onPress={() => {
              onSelect(option.value);
              if (demo) haptics.step();
              else onClose();
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.tilePressed }]}
          >
            {option.icon ? <View style={styles.icon}>{option.icon}</View> : null}
            <View style={styles.text}>
              <Text style={[styles.label, { color: colors.text, fontFamily: fonts.regular }, option.labelStyle]}>
                {option.label}
              </Text>
              {option.description ? (
                <Text style={[styles.description, { color: colors.textFaint, fontFamily: fonts.regular }]}>
                  {option.description}
                </Text>
              ) : null}
            </View>
            <Radio selected={option.value === selected} />
          </Pressable>
        ))}
        {footer}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  list: {
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderRadius: 16,
  },
  icon: {
    width: 26,
    alignItems: 'center',
  },
  text: {
    flex: 1,
    gap: 2,
  },
  label: {
    fontSize: 17,
  },
  description: {
    fontSize: 13,
  },
});
