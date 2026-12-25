import * as Linking from 'expo-linking';
import { Check, CircleAlert, ExternalLink, Eye, EyeOff, Image as ImageIcon } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { SERVICES, useConnectionsStore, type Service } from '@/data/connectionsStore';
import { canValidate, validateKey, type KeyCheck } from '@/data/validateKey';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { WIDGETS } from '@/root/registry';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';

/**
 * Settings → Cards & data → Connections: one key per outside service, shared by
 * every card that uses it. Each says which cards (or Background) use it and for what.
 */
export function ConnectionsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Sheet visible={visible} onClose={onClose} title="Connections">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={[styles.intro, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Keys for the services Root cards and Background connect to. Add one here and everything that uses it has it. Keys stay on this phone.
        </Text>
        {SERVICES.map((service) => (
          <ServiceBlock key={service.id} service={service} />
        ))}
      </ScrollView>
    </Sheet>
  );
}

function ServiceBlock({ service }: { service: Service }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const saved = useConnectionsStore((state) => state.keys[service.id] ?? '');
  const setKey = useConnectionsStore((state) => state.setKey);
  const [text, setText] = useState(saved);
  const [shown, setShown] = useState(false);
  // null: not tested yet (or can't be); 'checking' while the service is asked.
  const verified = useConnectionsStore((state) => state.verified[service.id]);
  const markVerified = useConnectionsStore((state) => state.markVerified);
  const [check, setCheck] = useState<KeyCheck | 'checking' | null>(verified && verified === saved ? { state: 'ok' } : null);
  const test = (key: string) => {
    if (!key || !canValidate(service.id)) return setCheck(null);
    setCheck('checking');
    void validateKey(service.id, key).then((result) => {
      // A slow answer about a key that has since been changed says nothing about the one there now.
      if (useConnectionsStore.getState().keys[service.id] !== key) return;
      setCheck(result);
      if (result?.state === 'ok') markVerified(service.id, key);
    });
  };
  // A key is tested once - when it's entered, or the first time the sheet sees one saved before testing was kept.
  // Once the service accepts it, it's never asked again.
  useEffect(() => {
    if (saved && saved !== verified) test(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const save = () => {
    if (text.trim() === saved) return;
    setKey(service.id, text);
    test(text.trim());
  };
  // Closing the sheet with the field still focused unmounts it without a blur: what was typed is still kept.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => () => saveRef.current(), []);
  const rejected = typeof check === 'object' && check?.state === 'bad';

  return (
    <View style={[styles.service, { borderTopColor: colors.border }]}>
      <View style={styles.head}>
        <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bold }]}>{service.name}</Text>
        {saved && check === 'checking' ? (
          <View style={styles.status}>
            <ActivityIndicator size="small" color={colors.textMuted} />
            <Text style={[styles.statusText, { color: colors.textMuted, fontFamily: fonts.medium }]}>Checking…</Text>
          </View>
        ) : saved && rejected ? (
          <View style={styles.status}>
            <CircleAlert size={14} color={colors.danger} />
            <Text style={[styles.statusText, { color: colors.danger, fontFamily: fonts.medium }]}>Not working</Text>
          </View>
        ) : saved ? (
          <View style={styles.status}>
            <Check size={14} color={colors.accent} />
            <Text style={[styles.statusText, { color: colors.accentText, fontFamily: fonts.medium }]}>{check && typeof check === 'object' && check.state === 'ok' ? 'Connected' : 'Saved'}</Text>
          </View>
        ) : (
          <Text style={[styles.statusText, { color: colors.textFaint, fontFamily: fonts.medium }]}>Not set</Text>
        )}
      </View>

      {service.uses.map((use) => {
        const { Icon, name } = use.card === 'background' ? { Icon: ImageIcon, name: 'Background' } : WIDGETS[use.card];
        return (
          <View key={use.card} style={styles.use}>
            <Icon size={15} color={colors.textMuted} />
            <Text style={[styles.useText, { color: colors.textMuted, fontFamily: fonts.regular }]}>
              <Text style={{ color: colors.text, fontFamily: fonts.semibold }}>{name}</Text>
              {` - ${use.what}`}
            </Text>
          </View>
        );
      })}

      <Surface material="inset" radius={17} style={styles.field}>
        <TextInput
          value={text}
          onChangeText={setText}
          onBlur={save}
          onSubmitEditing={save}
          returnKeyType="done"
          placeholder={service.placeholder}
          placeholderTextColor={colors.textFaint}
          secureTextEntry={!shown}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.input, { color: colors.text, fontFamily: fonts.medium }]}
        />
        {text ? (
          <Pressable onPress={() => setShown((s) => !s)} hitSlop={10}>
            {shown ? <EyeOff size={16} color={colors.textMuted} /> : <Eye size={16} color={colors.textMuted} />}
          </Pressable>
        ) : null}
      </Surface>

      {saved && typeof check === 'object' && check && check.state !== 'ok' ? (
        <Text style={[styles.howTo, { color: rejected ? colors.danger : colors.textMuted, fontFamily: fonts.regular }]}>{check.message}</Text>
      ) : null}
      <Text style={[styles.howTo, { color: colors.textFaint, fontFamily: fonts.regular }]}>{service.howTo}</Text>
      <PressableSurface material="inset" radius={15} onPress={() => void Linking.openURL(service.url)} style={styles.link}>
        <ExternalLink size={13} color={colors.text} />
        <Text style={[styles.linkText, { color: colors.text, fontFamily: fonts.medium }]}>Get a key</Text>
      </PressableSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  intro: {
    fontSize: 13,
    lineHeight: 18,
    paddingBottom: 12,
  },
  service: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
    gap: 8,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  name: {
    fontSize: 17,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusText: {
    fontSize: 13,
  },
  use: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  useText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 14,
    marginTop: 2,
  },
  input: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  howTo: {
    fontSize: 12,
    lineHeight: 17,
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    height: 30,
    paddingHorizontal: 12,
  },
  linkText: {
    fontSize: 13,
  },
});
