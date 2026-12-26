import { saveText } from './notes-export';

export * from '@/root/widgets/notes/exportNote';

/** Here a note goes on this computer, and you say where each time (src-tauri/src/features/notes.rs). */
export const exportNote = saveText;
