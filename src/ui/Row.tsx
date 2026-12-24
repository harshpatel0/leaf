import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { useSettingsSearchQuery } from '@/context/SettingsSearchContext';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SettingMediaView } from '@/ui/SettingMediaView';
import { haptics } from '@/utils/haptics';

interface BaseRowProps {
  label: string;
  description?: string;
  icon?: React.ReactNode;
  /** Extra words the settings search matches on (not shown). */
  keywords?: string;
  /** Key into SETTING_MEDIA: its photo or video shows under the row (nothing if there's no entry). */
  mediaId?: string;
}

interface NavRowProps extends BaseRowProps {
  variant: 'nav';
  value?: string;
  /** Rendered after `value` - e.g. a color swatch. */
  trailing?: React.ReactNode;
  onPress: () => void;
}

interface ToggleRowProps extends BaseRowProps {
  variant: 'toggle';
  value: boolean;
  onValueChange: (value: boolean) => void;
}

interface HeaderRowProps {
  variant: 'header';
  label: string;
}

type RowProps = NavRowProps | ToggleRowProps | HeaderRowProps;

/** The single settings-row primitive: header / nav / toggle share one layout. */
export function Row(props: RowProps) {
  const fonts = useFontFamily();
  const colors = useColors();
  const searchQuery = useSettingsSearchQuery()?.trim().toLowerCase();

  if (searchQuery) {
    if (props.variant === 'header') return null;
    const haystack = `${props.label} ${props.description ?? ''} ${props.keywords ?? ''}`.toLowerCase();
    if (!haystack.includes(searchQuery)) return null;
  }

  if (props.variant === 'header') {
    return <Text style={[styles.header, { fontFamily: fonts.medium, color: colors.textFaint }]}>{props.label}</Text>;
  }

  const flip =
    props.variant === 'toggle'
      ? (value: boolean) => {
          haptics.step();
          props.onValueChange(value);
        }
      : undefined;

  const content = (
    <View style={styles.row}>
      {props.icon ? <View style={styles.icon}>{props.icon}</View> : null}
      <View style={styles.textBlock}>
        <Text style={[styles.label, { fontFamily: fonts.regular, color: colors.text }]}>{props.label}</Text>
        {props.description ? (
          <Text style={[styles.description, { fontFamily: fonts.regular, color: colors.textFaint }]}>
            {props.description}
          </Text>
        ) : null}
      </View>
      {props.variant === 'toggle' ? (
        <Switch
          value={props.value}
          onValueChange={flip}
          // The row is the switch to a screen reader; this is its picture.
          importantForAccessibility="no"
          trackColor={{ false: colors.borderStrong, true: colors.accent }}
          thumbColor={props.value ? colors.accentInk : colors.text}
        />
      ) : (
        <View style={styles.trailing}>
          {props.value ? (
            <Text style={[styles.valueText, { fontFamily: fonts.regular, color: colors.textMuted }]} numberOfLines={1}>
              {props.value}
            </Text>
          ) : null}
          {props.trailing}
        </View>
      )}
    </View>
  );

  const media = props.mediaId ? (
    <SettingMediaView id={props.mediaId} on={props.variant === 'toggle' ? props.value : undefined} />
  ) : null;

  if (props.variant === 'nav') {
    return (
      <>
        <Pressable onPress={props.onPress} style={({ pressed }) => pressed && { backgroundColor: colors.tilePressed }}>
          {content}
        </Pressable>
        {media}
      </>
    );
  }

  // Anywhere on the row flips it, not just the switch.
  return (
    <>
      <Pressable
        onPress={() => flip?.(!props.value)}
        accessibilityRole="switch"
        accessibilityState={{ checked: props.value }}
        style={({ pressed }) => pressed && { backgroundColor: colors.tilePressed }}
      >
        {content}
      </Pressable>
      {media}
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  icon: {
    width: 22,
    alignItems: 'center',
    marginRight: 14,
  },
  textBlock: {
    flex: 1,
    gap: 2,
    paddingRight: 12,
  },
  label: {
    fontSize: 15,
  },
  description: {
    fontSize: 12,
  },
  valueText: {
    fontSize: 14,
    maxWidth: 170,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
