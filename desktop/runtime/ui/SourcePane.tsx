import { ClipboardType, File, Folder, RotateCw } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { formatAgo } from '@/utils/formatTime';
import { SurfaceFill } from '@/ui/Surface';

import { Chip } from '../../ui/parts/Chip';
import { Field } from '../../ui/parts/Field';
import { IconButton } from '../../ui/parts/IconButton';
import { Plate } from '../../ui/parts/Plate';
import { Faint, Problem, Title } from '../../ui/parts/Words';

import { again, allow, edit, openAddress, openEditor, pick, show, useRuntime, type From } from './store';
import { Toggle } from './Toggle';
import { XmlEditor } from './xml';

/** What you're trying: where it's from, what it may do, and its cards. */
export function SourcePane() {
  const { from, project, problem, opening, xml, showing } = useRuntime();
  const colors = useColors();
  const fonts = useFontFamily();
  const aFile = from?.type === 'file' ? /\.(zip|xml|cardpack)$/i.test(from.path) : null;
  const [address, setAddress] = useState(from?.type === 'server' ? from.address : '');
  return (
    <Plate style={styles.pane}>
      <ScrollView contentContainerStyle={styles.under}>
        <Title>Try</Title>
        <Field value={address} onChange={setAddress} onEnter={() => openAddress(address)} placeholder="Server address" label="Server address" />
        <View style={styles.row}>
          <Chip Icon={File} label="File" on={aFile === true} onPress={() => void pick(false)} />
          <Chip Icon={Folder} label="Folder" on={aFile === false} onPress={() => void pick(true)} />
          <Chip Icon={ClipboardType} label="XML" on={from?.type === 'xml'} onPress={() => void openEditor()} />
        </View>

        {from && from.type !== 'xml' ? <Source from={from} /> : null}
        {!from || (!project && !problem && !opening) ? <Faint>A card pack is a zip, one XML file, or the folder you’d zip. You can drop one on the window.</Faint> : null}
        {opening ? <Faint>Opening…</Faint> : null}
        {problem ? <Problem>{problem}</Problem> : null}
        {problem && project ? <Faint>The last one that worked is still showing.</Faint> : null}
        {project?.type === 'pack' ? project.warnings.map((warning) => <Problem key={warning}>{warning}</Problem>) : null}

        {from?.type === 'xml' ? (
          <View style={styles.editor}>
            <SurfaceFill material="inset" borderRadius={18} />
            <XmlEditor value={xml} onChange={edit} label="The card, in XML" />
          </View>
        ) : null}

        {project?.type === 'pack' && project.pack.code ? <Permissions sites={project.pack.meta.sites} /> : null}

        {project && project.cards.length > 1 ? (
          <>
            <Title>Cards</Title>
            <View style={styles.row}>
              {project.cards.map((card) => <Chip key={card.kind} label={card.title} on={card.kind === showing.kind} onPress={() => show({ kind: card.kind })} />)}
            </View>
          </>
        ) : null}
        {project ? <Text style={[styles.about, { color: colors.textFaint, fontFamily: fonts.regular }]}>{about()}</Text> : null}
      </ScrollView>
    </Plate>
  );
}

function about(): string {
  const { project } = useRuntime.getState();
  if (!project) return '';
  if (project.type === 'server') return `${project.name}, a card server`;
  const { name, version, author } = project.pack.meta;
  return [`${name}${version ? ` ${version}` : ''}`, author && `by ${author}`].filter(Boolean).join(' ');
}

/** The file or server that's open, and when it was last taken in. */
function Source({ from }: { from: Exclude<From, { type: 'xml' }> }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const loadedAt = useRuntime((state) => state.loadedAt);
  const now = useNow();
  const name = from.type === 'server' ? from.address : (from.path.split(/[\\/]/).filter(Boolean).at(-1) ?? from.path);
  return (
    <View style={styles.source}>
      <View style={styles.fill}>
        <Text numberOfLines={1} style={{ color: colors.text, fontFamily: fonts.semibold, fontSize: 14 }}>{name}</Text>
        {loadedAt ? <Faint>{`${from.type === 'file' ? 'Watching. Read' : 'Asked'} ${formatAgo(loadedAt, now)}`}</Faint> : null}
      </View>
      <IconButton Icon={RotateCw} label="Read it again" hinted onPress={again} />
    </View>
  );
}

function Permissions({ sites }: { sites: string[] }) {
  const allowed = useRuntime((state) => state.allowed);
  return (
    <>
      <Title>Allow</Title>
      <Toggle label="Run its code" on={allowed.code} onChange={(code) => allow({ code })} />
      {sites.length > 0 ? (
        <>
          <Toggle label="Use the internet" on={allowed.internet} onChange={(internet) => allow({ internet })} />
          <Faint>{sites.join(', ')}</Faint>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  pane: { width: 320 },
  under: { padding: 18, gap: 12, flexGrow: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fill: { flex: 1, minWidth: 0 },
  editor: { flexGrow: 1, minHeight: 240 },
  about: { fontSize: 12 },
});
