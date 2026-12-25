import { AppWindow, Archive, File, FileSpreadsheet, FileText, Film, Folder, Image, Music, type LucideIcon } from 'lucide-react-native';

export type FileKind = 'folder' | 'picture' | 'video' | 'sound' | 'document' | 'sheet' | 'archive' | 'app' | 'file';

const ENDINGS: Partial<Record<FileKind, string>> = {
  picture: 'jpg jpeg png gif webp bmp heic heif avif dng svg',
  video: 'mp4 m4v mkv webm mov 3gp avi',
  sound: 'mp3 m4a aac ogg opus flac wav mid amr',
  document: 'pdf txt md doc docx odt rtf epub ppt pptx odp html json xml log',
  sheet: 'csv tsv xls xlsx ods',
  archive: 'zip rar 7z tar gz xz',
  app: 'apk apks xapk',
};

const KIND_OF = new Map(Object.entries(ENDINGS).flatMap(([kind, all]) => all.split(' ').map((ending) => [ending, kind as FileKind] as const)));

/** What sort of file it is, going by its name. */
export const kindOf = ({ name, folder }: { name: string; folder: boolean }): FileKind =>
  folder ? 'folder' : (KIND_OF.get(name.slice(name.lastIndexOf('.') + 1).toLowerCase()) ?? 'file');

export const KINDS: Record<FileKind, { label: string; Icon: LucideIcon; colour: string }> = {
  folder: { label: 'Folder', Icon: Folder, colour: '#E0B25B' },
  picture: { label: 'Picture', Icon: Image, colour: '#6FB3E0' },
  video: { label: 'Video', Icon: Film, colour: '#B08AE0' },
  sound: { label: 'Sound', Icon: Music, colour: '#E08AB0' },
  document: { label: 'Document', Icon: FileText, colour: '#8AA6E0' },
  sheet: { label: 'Spreadsheet', Icon: FileSpreadsheet, colour: '#7CC48E' },
  archive: { label: 'Archive', Icon: Archive, colour: '#C9A27C' },
  app: { label: 'App', Icon: AppWindow, colour: '#8BC47C' },
  file: { label: 'File', Icon: File, colour: '#9A9A9A' },
};
