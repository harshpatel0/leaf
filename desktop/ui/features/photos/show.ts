import type { DeskPhoto } from '@/desk/format';

import { sizeText } from '../../parts/size';
import type { Viewed } from '../../parts/Viewer';
import { GAP } from '@/utils/gap';

export const when = (time: number) => new Date(time).toLocaleString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export const viewed = (photo: DeskPhoto): Viewed => ({
  what: { photo: photo.id },
  name: photo.name,
  kind: photo.video ? 'video' : 'picture',
  detail: `${when(photo.time)}${GAP}${sizeText(photo.size)}`,
});
