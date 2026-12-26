import { host } from '../ui/link/host';

type Result = { ok: true; where: string } | { ok: false; reason: string | null };

/** `Saved` in src-tauri/src/features/notes.rs: null when you backed out. */
const result = (saving: Promise<string | null>): Promise<Result> =>
  saving.then(
    (where) => (where ? { ok: true, where } : { ok: false, reason: null }),
    (e: unknown) => ({ ok: false, reason: e instanceof Error ? e.message : String(e) }),
  );

export const saveText = (name: string, text: string): Promise<Result> => result(host.call('save_note', { name, text }));
export const savePdf = (name: string, page: string): Promise<Result> => result(host.call('save_note_pdf', { name, page }));
