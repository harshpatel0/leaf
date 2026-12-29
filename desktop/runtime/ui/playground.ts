/**
 * The Playground: one example of everything CardKit has, each a small card pack of its own that Leaf reads as it reads yours.
 * tools/card-tests/playground.test.ts fails when the docs list something that isn't here. No imports but the format.
 */
import { ALIGNS, CARDKIT, CHARTS, GAPS, KEYBOARDS, KINDS, LOOKS, SHAPES, SHOWS, SIZES, STATUSES, STYLES, TEXT_ALIGNS, TONES } from '@/external/format';

/** Which of a pack's files the XML goes in: the card, its settings in cards.xml, or one of its extras. */
export type Part = 'card' | 'settings' | 'ataglance' | 'assistant';

export interface Example {
  id: string;
  group: string;
  name: string;
  /** What it takes. */
  takes: string;
  xml: string;
  in: Part;
  view: 'pinned' | 'open' | 'collapsed' | 'half' | 'full' | 'glance' | 'settings';
}

export const PICTURE = 'picture.jpg';

const list = (name: string, values: readonly string[]) => `${name}: ${values.join(', ')}`;
const lines = (...all: string[]) => all.join('\n');
const card = (...inside: string[]) => lines(`<card version="${CARDKIT}">`, ...inside.map((line) => line.replace(/^/gm, '  ')), '</card>');
const soon = 1798761600000;

const part = (group: string, name: string, takes: string, ...inside: string[]): Example => ({ id: name, group, name, takes, xml: card(...inside), in: 'card', view: 'open' });
const whole = (id: string, group: string, name: string, view: Example['view'], takes: string, ...inside: string[]): Example => ({ id, group, name, takes, xml: card(...inside), in: 'card', view });
const setting = (type: string, takes: string, xml: string): Example => ({ id: `setting-${type}`, group: 'Settings', name: type, takes, xml, in: 'settings', view: 'settings' });

const OPTIONS = '  <option value="afl" detail="Australian rules">AFL</option>\n  <option value="nrl">NRL</option>\n  <option value="nbl">NBL</option>';

export const EXAMPLES: Example[] = [
  part('Layout', 'column', `${list('gap', GAPS)}. ${list('align', ALIGNS)}. action or open makes it a button.`, '<column gap="medium" align="centre">', '  <text>One</text>', '  <text>Two</text>', '  <text>Three</text>', '</column>'),
  part('Layout', 'row', `gap, align, wrap, scroll, size. ${list('align', ALIGNS)}.`, '<row align="spread">', '  <text grow="true">Parcels</text>', '  <badge tone="good">2 today</badge>', '</row>', '<row scroll="true" size="small">', ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => `  <box><text>${day}</text></box>`), '</row>'),
  part('Layout', 'grid', 'columns: 1 to 4. gap.', '<grid columns="3">', ...[1, 2, 3, 4, 5, 6].map((n) => `  <box><text align="centre">${n}</text></box>`), '</grid>'),
  part('Layout', 'box', `${list('tone', TONES)}. action or open.`, ...TONES.map((tone) => `<box tone="${tone}"><text>${tone}</text></box>`)),
  part('Layout', 'divider', 'Nothing.', '<text>Above</text>', '<divider/>', '<text>Below</text>'),
  part('Layout', 'fallback', 'Drawn when Leaf doesn’t know the part around it.', '<hologram>', '  <fallback>', '    <text>This Leaf can’t draw a hologram, so it draws this.</text>', '  </fallback>', '</hologram>'),
  part('Layout', 'any part', 'id, hidden, and grow in a row.', '<row>', '  <text grow="true">Takes the spare room</text>', '  <badge>id="a"</badge>', '</row>', '<text hidden="true">Never seen</text>'),

  part('Words', 'text', `${list('style', STYLES)}. ${list('tone', TONES)}. lines, bold, strike. ${list('align', TEXT_ALIGNS)}.`, ...STYLES.map((style) => `<text style="${style}">${style}</text>`), '<text bold="true" tone="accent" align="end">Bold, accent, at the end</text>'),
  part('Words', 'marks', '<b>, <i>, <s>, <code>, <a url> and <a open> inside a text.', '<text><b>Bold</b>, <i>italic</i>, <s>struck</s> and <code>code</code>. A <a url="https://example.com">web link</a> or a <a open="details">page</a>.</text>', '<page name="details" title="Details">', '  <text>A page of the card.</text>', '</page>'),
  part('Words', 'badge', `Up to 40 characters. ${list('tone', TONES)}.`, '<row wrap="true">', ...TONES.map((tone) => `  <badge tone="${tone}">${tone}</badge>`), '</row>'),
  part('Words', 'link', 'url, https only.', '<link url="https://example.com/track">Track the parcel</link>'),
  part('Words', 'time', `at: epoch milliseconds. ${list('show', SHOWS)}. style, tone.`, ...SHOWS.map((show) => `<row align="spread">\n  <text>${show}</text>\n  <time at="${soon}" show="${show}"/>\n</row>`)),

  part('Numbers', 'stat', 'label, value, change, icon, tone.', '<grid>', '  <stat label="Steps" value="8,204" change="+12%" tone="good" icon="footprints"/>', '  <stat label="Bills" value="$86" change="-$4" tone="bad" icon="receipt"/>', '</grid>'),
  part('Numbers', 'chart', `${list('type', CHARTS)}. values, labels, min, max, alt. ${list('size', SIZES)}. tone.`, ...CHARTS.map((type) => `<chart type="${type}" values="3, 8, 5, 12, 9" labels="M, T, W, T, F" alt="This week"/>`)),
  part('Numbers', 'ring', `value: 0 to 1. A few words inside. label. ${list('size', SIZES)}. tone.`, '<row align="centre">', ...SIZES.map((size) => `  <ring value="0.6" size="${size}" label="${size}">60%</ring>`), '</row>'),
  part('Numbers', 'progress', 'value: 0 to 1. tone.', '<progress value="0.25" tone="warning"/>', '<progress value="0.8"/>'),

  part('Pictures', 'icon', `name, from Leaf’s list. ${list('size', SIZES)}. tone.`, '<row align="spread">', ...['leaf', 'sun', 'bus', 'package', 'heart', 'bell'].map((name) => `  <icon name="${name}" size="large" tone="accent"/>`), '</row>'),
  part('Pictures', 'image', `src, srcDark, alt, caption, ratio. ${list('shape', SHAPES)}. action or open.`, `<image src="${PICTURE}" alt="The sea" caption="shape=&quot;card&quot;"/>`, `<image src="${PICTURE}" alt="The sea" shape="round" ratio="1"/>`),
  part('Pictures', 'list', `<item>s with detail, trailing, icon, image, checked, progress, badge, tone. ${list('look', LOOKS)}. id and more for a list that goes on.`, '<list>', '  <item icon="package" detail="Left at the door" trailing="9:41">Parcel</item>', '  <item checked="true">Water the plants</item>', '  <item progress="0.4" badge="new" tone="accent">Download</item>', '</list>', '<list look="stories">', `  <item image="${PICTURE}" trailing="Example News">A headline with its picture</item>`, '</list>'),

  part('Controls', 'button', `icon, confirm, copy, share. ${list('kind', KINDS)}. action or open.`, '<row>', '  <button kind="main" icon="check" action="done">Done</button>', '  <button action="later">Later</button>', '  <button kind="danger" action="delete" confirm="Delete it?">Delete</button>', '</row>', '<row>', '  <button icon="copy" copy="LEAF-1234">Copy</button>', '  <button icon="share" share="From my card">Share</button>', '</row>'),
  part('Controls', 'input', `id, label, placeholder, value, lines, paste. ${list('keyboard', KEYBOARDS)}. action.`, '<input id="note" label="Note" placeholder="Write something" paste="true" action="save"/>', '<input id="long" lines="3" placeholder="A few lines"/>', '<button action="save">Save</button>'),
  part('Controls', 'switch', 'on, action.', '<switch on="true" action="porch">Porch light</switch>', '<switch action="shed">Shed light</switch>'),
  part('Controls', 'choice', '<option value>s. label, value, scroll, action.', '<choice label="Show" value="day" action="range">', '  <option value="day">Day</option>', '  <option value="week">Week</option>', '  <option value="month">Month</option>', '</choice>'),
  part('Controls', 'slider', 'value, min, max, step, unit, action.', '<slider value="40" unit="%" action="dim">Brightness</slider>'),
  part('Controls', 'stepper', 'value, min, max, step, unit, action.', '<stepper value="3" min="0" max="12" action="glasses">Glasses</stepper>'),

  whole('views', 'Card', 'views', 'open', '<collapsed>, <half>, <expanded> and <fullscreen>. Change the view above the phone.', '<collapsed>', '  <text>Folded</text>', '</collapsed>', '<half>', '  <text style="big">Half</text>', '</half>', '<expanded>', '  <text style="big">Open</text>', '</expanded>', '<fullscreen>', '  <text style="big">Full screen</text>', '</fullscreen>'),
  whole('pinned', 'Card', 'pinned', 'pinned', 'text, icon, time, one button with an icon, and one progress along the bottom.', '<pinned>', '  <text>1 arriving today</text>', `  <time at="${soon}" show="countdown" tone="accent"/>`, '  <button icon="check" action="collected">Collected</button>', '  <progress value="0.8"/>', '</pinned>', '<text>Look at this one pinned.</text>'),
  whole('page', 'Card', 'page', 'open', 'name, title. Anything tapped can open it.', '<button open="details">Open the page</button>', '<page name="details" title="Details">', '  <text style="big">Parcel 12</text>', '  <button open="details" fullscreen="true">Full screen</button>', '</page>'),
  ...STATUSES.filter((status) => status !== 'ok').map((status) => ({ id: status, group: 'Card', name: status, takes: 'status on <card>, with a message.', xml: lines(`<card version="${CARDKIT}" status="${status}" message="${status === 'error' ? 'The server is having a rest.' : 'Say where you live in Settings.'}">`, '  <text>The card as it was.</text>', '</card>'), in: 'card' as const, view: 'open' as const })),

  setting('switch', 'key, label, help, default, when. Any setting takes help and when.', '<setting key="alerts" type="switch" label="Alerts" help="Tell me when it arrives" default="true"/>\n<setting key="sound" type="switch" label="Sound" when="alerts"/>'),
  setting('text', `placeholder. ${list('keyboard', KEYBOARDS)}.`, '<setting key="place" type="text" label="Suburb" placeholder="Where you live"/>'),
  setting('number', 'min, max, step, unit.', '<setting key="goal" type="number" label="Goal" default="8" min="1" max="20" unit="glasses"/>'),
  setting('choice', '<option>s with value, detail, icon, image. ask or search to get them from a server.', `<setting key="league" type="choice" label="League">\n${OPTIONS}\n</setting>`),
  setting('many', '<option>s. selected="true" for the default.', `<setting key="leagues" type="many" label="Leagues">\n${OPTIONS}\n</setting>`),
  setting('list', '<option>s as suggestions, typed, max.', `<setting key="order" type="list" label="In this order" typed="true">\n${OPTIONS}\n</setting>`),
  setting('time', 'default: "07:30".', '<setting key="wake" type="time" label="Remind me at" default="07:30"/>'),
  setting('date', 'default: "2026-12-25".', '<setting key="due" type="date" label="Due" default="2026-12-25"/>'),
  setting('section', 'A heading.', '<setting type="section" label="Notifications"/>\n<setting key="alerts" type="switch" label="Alerts"/>'),
  setting('note', 'A line of words.', '<setting type="note" label="Times are those of your phone."/>'),
  setting('button', 'button, action or open, confirm, danger.', '<setting type="button" label="Sign out of the server" button="Sign out" action="signout" confirm="Sign out?" danger="true"/>'),

  { id: 'ataglance', group: 'Extras', name: 'At a Glance', takes: '<item id title> with icon, at, until, open, and a button with its action.', in: 'ataglance', view: 'glance', xml: lines(`<ataglance version="${CARDKIT}">`, `  <item id="p1" icon="package" title="Parcel at the door" button="Collected" action="collected">From Example Books</item>`, '</ataglance>') },
  { id: 'assistant', group: 'Extras', name: 'Assistant', takes: '<action id label confirm> with <say> phrases. {blanks} are filled by what’s said.', in: 'assistant', view: 'open', xml: lines(`<assistant version="${CARDKIT}">`, '  <action id="lights" label="Turn on the lights">', '    <say>turn on the {room} lights</say>', '    <say>lights on in the {room}</say>', '  </action>', '</assistant>') },
];

const KIND = 'play';
/** What Leaf shows for a card whose XML isn't the thing being tried. */
const STANDING = card('<text tone="muted">A card to hang it on.</text>');

/** The files of the pack that shows `example`, with `xml` as it's been edited. `nth` keeps its cards apart from each other's. */
export function filesFor(example: Example, xml: string, nth: number): { kind: string; files: Record<string, string> } {
  const kind = `${KIND}${nth}`;
  const inside = example.in === 'settings' ? xml : '';
  const flags = `${example.in === 'ataglance' ? ' ataglance="true"' : ''}${example.in === 'assistant' ? ' assistant="true"' : ''}`;
  const files: Record<string, string> = {
    'metadata.json': JSON.stringify({ name: 'Playground' }),
    'cards.xml': `<cards version="${CARDKIT}"><card kind="${kind}" title="${example.name.replace(/_/g, ' ').replace(/^./, (first) => first.toUpperCase())}" icon="leaf" half="true"${flags}>${inside}</card></cards>`,
    [`${kind}.xml`]: example.in === 'card' ? xml : STANDING,
  };
  if (example.in === 'ataglance' || example.in === 'assistant') files[`${kind}/${example.in}.xml`] = xml;
  return { kind, files };
}
