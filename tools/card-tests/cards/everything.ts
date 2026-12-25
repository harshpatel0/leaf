/** One card that uses everything the kit has. everything.py and Everything.kt are the same card: the tests hold all three to that. */
import { a, badge, bold, box, button, card, Cards, chart, choice, column, divider, does, feed, found, glanceItem, grid, icon, image, input, italic, item, link, list, moreItems, option, page, progress, ring, row, setting, slider, stat, stepper, storedItem, text, time, toggle } from '../../card-kits/leafcards';

const NASTY = '<&"> \u0001\n\ud83dé😀';

export function everything(options: ConstructorParameters<typeof Cards>[1] = {}) {
  let count = 0;
  let crashed = false;
  return new Cards('Test & co', { image: '/icon.png', ...options }).card(
    'all',
    {
      title: 'All',
      icon: 'zap',
      about: 'Everything',
      half: true,
      settings: [
        setting.section('Section'),
        setting.many('many', 'Many', { a: 'A', b: 'B' }, ['b']),
        setting.list('list', 'List', [], [], { search: true, max: 3 }),
        setting.time('time', 'Time', '07:30', { when: 'many=b' }),
        setting.date('date', 'Date'),
        setting.number('number', 'Number', 8, { min: 1, max: 20, unit: 'cm' }),
        setting.choice('choice', 'Choice', { x: 'X', y: 'Y' }, 'y'),
        setting.text('text', 'Text', 'hi', { placeholder: 'Type' }),
        setting.toggle('switch', 'Switch', true, { help: 'On or off' }),
        setting.button('Reset', { action: 'reset' }, { button: 'Do it', confirm: 'Sure?', danger: true }),
        setting.note('Note'),
      ],
      options: { list: (ask, typed) => found([option(`${typed}${ask.settings.many.length}`, `Found ${typed}`, { detail: 'd', icon: 'star' })], 'None') },
      pages: {
        story: (ask, id) =>
          id === 'gone' ? null : ask.action === 'delete' ? page({ go: 'back', message: 'Deleted' }) : page({ title: `Story ${id}` }, text(['a ', bold('b'), italic('i'), a('web', { url: 'https://a.com/' }), a('page', { open: 'story/2' })]), button('Delete', 'delete')),
      },
      more: { feed: (_ask, from) => moreItems([item(`item ${from}`, { open: 'story/9' })], from === '1' ? 2 : null) },
      glance: () => [glanceItem('g', 'Glance', 'words', { icon: 'zap', button: 'Go', action: 'go' })],
      assistant: { hi: { label: 'Hi', confirm: 'Sure?', phrases: ['say hi to {name}'], run: (ask) => [`Hi ${ask.inputs.name}`, 'line'] } },
      stored: (ask) => {
        if (ask.clear.includes('count')) count = 0;
        return [storedItem('count', 'Count', `${count} kept`, { size: 12, clear: true }), storedItem('log', 'Log', 'fixed', { clear: false })];
      },
    },
    (ask) => {
      if (ask.action === 'crash' && !crashed) {
        crashed = true;
        throw new Error('On purpose');
      }
      if (ask.action === 'add') count += 1;
      if (ask.action === 'reset') return card({ save: { many: [], list: [option('z', 'Zed')], time: '08:00' } }, text('reset'));
      return card(
        {
          summary: `${count}`,
          state: count,
          refreshAfter: 60,
          pages: { 'story/1': page({ title: 'One' }, text('1')) },
          pinned: [text('pin'), progress(0.5)],
          half: text('half'),
          fullscreen: text('full'),
          collapsed: text(`${ask.action ?? 'none'} ${ask.settings.many.join('+')}`),
          expanded: [
            text(NASTY, { style: 'big', tone: 'warning', bold: true }),
            icon('smile', { size: 'small' }),
            badge('b', { tone: 'good' }),
            row({ gap: 'none', scroll: true, size: 'large' }, text('x'), text('y')),
            column({}, divider()),
            grid({ columns: 2 }, stat('l', 1, { change: '+1', icon: 'zap' }), ring(0.5, '50%')),
            box({ tone: 'bad', open: 'story/1', fullscreen: true }, text('t')),
            chart([1, 2.5], { type: 'bars', labels: ['a,b', 'c'], min: 0 }),
            time(1_798_182_000_000, { show: 'clock' }),
            image('/a.png', 'a', { srcDark: '/b.png', caption: 'c' }),
            feed('feed', { more: 1, look: 'stories' }, item('i', { checked: true, progress: 0.25, action: 'z' })),
            list(item('plain')),
            button('Add', 'add', { kind: 'main' }),
            does('Copy', { copy: 'words' }, { icon: 'copy' }),
            toggle('s', 'f', true),
            choice('c', { x: 'X' }, 'x', { scroll: true }),
            slider('s', 'v', 3, { min: 0, max: 9 }),
            stepper('s', 'w', 3),
            input('id', { keyboard: 'email', lines: 3, paste: true }),
            link('w', 'https://a.b/'),
          ],
        },
      );
    },
  );
}
