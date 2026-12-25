import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { openPage } from '../../pages';
import { Link } from '../../parts/Link';
import { Panel } from '../../parts/Panel';
import { Faint } from '../../parts/Words';
import { useReady } from '../ready';
import { getFile } from '../transfers';

import { FileRow } from './FileRow';

import { loadRecent, useRecentFiles } from './store';

/** Files added lately, on the first page. */
export function RecentFiles() {
  const { list } = useRecentFiles();
  const { ready } = useReady();
  useEffect(() => {
    if (!ready) return;
    void loadRecent();
    window.addEventListener('focus', loadRecent);
    return () => window.removeEventListener('focus', loadRecent);
  }, [ready]);
  return (
    <Panel title="Recent files" action={<Link label="Browse" onPress={() => openPage('files')} />}>
      {!ready ? <Faint>Open Files to look through your phone.</Faint> : list.length === 0 ? <Faint>Nothing new lately.</Faint> : null}
      {list.length > 0 ? <View style={styles.list}>{list.map((file) => <FileRow key={file.path} file={file} onCopy={() => getFile({ path: file.path })} />)}</View> : null}
    </Panel>
  );
}

const styles = StyleSheet.create({ list: { marginHorizontal: -8 } });
