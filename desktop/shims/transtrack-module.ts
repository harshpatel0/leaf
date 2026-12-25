import { call, onPhone, present } from './phone';

export default present({
  read: (path: string) => call('transtrack.read', path),
  act: (action: string, id: string) => call('transtrack.act', action, id),
  open: (link: string | null) => onPhone('transtrack.open', link),
});
