import { router } from 'expo-router';
import { Check, KeyRound, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { SERVICES, useConnectionsStore, type ServiceId } from '@/data/connectionsStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PressableSurface, Surface } from '@/ui/Surface';

/** One labelled line inside a card's settings: label left, controls right. Shared with widgets. */
export function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={[styles.settingRow, { borderTopColor: colors.border }]}>
      <Text style={[styles.settingLabel, { color: colors.text, fontFamily: fonts.medium }]}>{label}</Text>
      <View style={styles.settingControls}>{children}</View>
    </View>
  );
}

/** Round icon / text button for card settings. Shared with widgets. */
export function SmallButton({
  children,
  onPress,
  disabled,
  selected,
}: {
  children: React.ReactNode;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
}) {
  return (
    <PressableSurface
      material={selected ? 'accent' : 'inset'}
      radius={17}
      onPress={onPress}
      disabled={disabled}
      style={[styles.smallButton, disabled && styles.disabled]}
    >
      {children}
    </PressableSurface>
  );
}

/** A labelled row of choice chips that wraps (a line, a station, days of the week). Shared with widgets. */
export function ChipRow({ label, children }: { label: string; children: React.ReactNode }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={[styles.chipRow, { borderTopColor: colors.border }]}>
      <Text style={[styles.chipLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>{label}</Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

/** One choice in a ChipRow, lit in the accent when selected. */
export function Chip({ label, selected = false, onPress, icon: Icon }: { label: string; selected?: boolean; onPress: () => void; icon?: LucideIcon }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <SmallButton selected={selected} onPress={onPress}>
      <View style={styles.chipInner}>
        {Icon ? <Icon size={13} color={selected ? colors.accentInk : colors.textMuted} /> : null}
        <Text style={[styles.chipText, { color: selected ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{label}</Text>
      </View>
    </SmallButton>
  );
}

/**
 * The outside services a card uses, each ticked when its key is in
 * Settings → Cards & data → Connections (shared by every card) - tap to go there.
 */
export function ConnectionsRow({ services }: { services: ServiceId[] }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const keys = useConnectionsStore((state) => state.keys);
  return (
    <SettingRow label="Connections">
      {services.map((id) => {
        const on = !!keys[id];
        return (
          <View key={id} style={styles.chipInner}>
            {on ? <Check size={13} color={colors.accent} /> : null}
            <Text style={[styles.chipText, { color: on ? colors.text : colors.textFaint, fontFamily: fonts.medium }]}>
              {SERVICES.find((s) => s.id === id)?.name}
            </Text>
          </View>
        );
      })}
      <SmallButton onPress={() => router.push({ pathname: '/settings', params: { open: 'connections' } })}>
        <KeyRound size={15} color={colors.text} />
      </SmallButton>
    </SettingRow>
  );
}

/**
 * Saves a text field that goes away while it's still being typed in (the settings closed with their ✓): no blur event reaches it
 * then. Call the returned function as its text changes; a field that wasn't typed in saves nothing.
 */
export function useSaveOnClose(save: () => void): () => void {
  const typed = useRef(false);
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  useEffect(
    () => () => {
      if (typed.current) latest.current();
    },
    [],
  );
  return () => {
    typed.current = true;
  };
}

/** A text setting (a key, an address), saved when you leave the field or press done. Shared with widgets. */
export function TextSetting({
  label,
  value,
  placeholder,
  onSave,
  secret = false,
  width = 180,
  capitalize = false,
  keyboard = 'default',
}: {
  label: string;
  value: string;
  placeholder: string;
  onSave: (value: string) => void;
  secret?: boolean;
  width?: number;
  /** A name people read (a list called “Shopping”): capitalise words and let the keyboard correct. Off for keys and addresses. */
  capitalize?: boolean;
  keyboard?: KeyboardTypeOptions;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(value);
  const save = () => {
    const next = text.trim();
    if (next !== value) onSave(next);
  };
  const typing = useSaveOnClose(save);
  return (
    <SettingRow label={label}>
      <Surface material="inset" radius={17} style={[styles.field, { width }]}>
        <TextInput
          value={text}
          onChangeText={(next) => {
            typing();
            setText(next);
          }}
          onBlur={save}
          onSubmitEditing={save}
          returnKeyType="done"
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          keyboardType={keyboard}
          secureTextEntry={secret}
          autoCapitalize={capitalize ? 'words' : 'none'}
          autoCorrect={capitalize}
          style={[styles.fieldInput, { color: colors.text, fontFamily: fonts.medium }]}
        />
      </Surface>
    </SettingRow>
  );
}

const styles = StyleSheet.create({
  field: {
    height: 34,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  fieldInput: {
    fontSize: 14,
    paddingVertical: 0,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 50,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  settingLabel: {
    flexShrink: 1,
    fontSize: 15,
  },
  settingControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  disabled: {
    opacity: 0.3,
  },
  chipRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    gap: 8,
  },
  chipLabel: {
    fontSize: 13,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chipInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  chipText: {
    fontSize: 13,
  },
  smallButton: {
    minWidth: 36,
    height: 34,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
