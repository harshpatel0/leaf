/** What Leaf makes of an answer (src/external/xml.ts and format.ts): good, wrong and hostile. */
import { describe, expect, test } from 'bun:test';

import {
  FormatError,
  isShown,
  NewerKitError,
  parseCard,
  parseDescription,
  parseOptions,
  parsePage,
  savedValue,
  settingValues,
  type SettingField,
} from '../../src/external/format';
import { parseXml } from '../../src/external/xml';
import { inView, notesOn, partIn } from './helpers';

const card = (inside: string, attributes = '') => parseCard(`<card version="3" ${attributes}>${inside}</card>`);
const fieldsIn = (inside: string): SettingField[] => parseDescription(`<cards version="3"><card kind="a" title="A">${inside}</card></cards>`).cards[0].settings;

const quickly = (what: () => unknown, ms = 300) => {
  const start = performance.now();
  try {
    what();
  } catch {
    // Refusing it is fine, as long as it doesn't take long.
  }
  expect(performance.now() - start).toBeLessThan(ms);
};

describe('XML', () => {
  test('reads what people write', () => {
    expect(parseXml('﻿<?xml version="1.0" encoding="UTF-8"?>\n<!-- hi --><a b=\'1 &gt; 0\'>x &amp; y<![CDATA[<z>&]]></a>\n')).toMatchObject({ name: 'a', text: 'x & y<z>&' });
    expect(parseXml('<a>\n  one\n  two&#10;three &#x1F600;\n</a>').text).toBe('one two\nthree 😀');
    expect(parseXml('<a __proto__="x" constructor="y"/>').attributes.get('toString')).toBeUndefined();
  });

  test.each<[string, RegExp]>([
    ['', /empty/],
    ['{"version":1}', /isn’t XML/],
    ['<a>', /never closed/],
    ['<a></b>', /closed by/],
    ['</a>', /closes nothing/],
    ['<a/><b/>', /after the end/],
    ['<a/>x', /after the end/],
    ['<a>\n\nfish & chips</a>', /line 3/],
    ['<a>&nbsp;</a>', /XML knows/],
    ['<a>&#0;</a>', /XML knows/],
    ['<a>&#xD800;</a>', /XML knows/],
    ['<a>1 < 2</a>', /&lt;/],
    ['<a b=1/>', /quotes/],
    ['<a b/>', /no value/],
    ['<a b="1" b="2"/>', /twice/],
    ['<a b="1"c="2"/>', /mistake/],
    ['<a b="1', /closed/],
    ['<a', /finished/],
    ['<a><!-- x</a>', /closed/],
    ['<!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>', /DOCTYPE/],
    ['<!DOCTYPE a SYSTEM "file:///etc/passwd"><a/>', /DOCTYPE/],
    ['<a><?php x?></a>', /declarations/],
    ['<?xml version="1.0" encoding="UTF-16"?><a/>', /UTF-8/],
    ['<a>'.repeat(30), /deep/],
    [`<a>${'<b/>'.repeat(4000)}</a>`, /too many/],
  ])('refuses %p', (xml, reason) => {
    expect(() => parseXml(xml)).toThrow(reason);
  });

  test('is never slow, whatever it’s sent', () => {
    for (const xml of [`<a ${' '.repeat(250_000)}>`, `<a b="${'&'.repeat(250_000)}`, '<'.repeat(250_000), `<a>${'&amp;'.repeat(50_000)}</a>`, `<a>${' \n'.repeat(120_000)}</a>`, `<a>${'\t '.repeat(120_000)}x</a>`]) quickly(() => parseXml(xml));
    for (const value of [`${'1'.repeat(200_000)}x`, '1e'.repeat(1000)]) quickly(() => partIn(`<progress value="${value}"/>`), 200);
  });
});

describe('cards', () => {
  test('a view that’s missing borrows the nearest', () => {
    const answer = card('<expanded><text>e</text></expanded><collapsed/>');
    expect(inView(answer, 'collapsed')).toBeNull();
    expect(inView(answer, 'half')).toBeNull();
    expect(inView(answer, 'fullscreen').text).toBe('e');
    expect(inView(card('<text>x</text>'), 'half').text).toBe('x');
    expect(inView(card(''), 'expanded')).toBeNull();
  });

  test('refuses what isn’t a card, and what’s over a limit', () => {
    for (const xml of ['<card/>', '<cards version="1"/>', '<html version="1"/>', '<card version="x"/>']) expect(() => parseCard(xml)).toThrow(FormatError);
    expect(() => partIn('<column>'.repeat(9) + '</column>'.repeat(9))).toThrow(/deep/);
    expect(() => partIn('<divider/>'.repeat(201))).toThrow(/200/);
    expect(() => partIn(`<list>${'<item>a</item>'.repeat(300)}</list>`)).toThrow(/200/);
    expect(() => partIn(`<text>${'a'.repeat(2001)}</text>`)).toThrow(/2000/);
    expect(() => partIn(`<text>${'<b>aaaaaaaaaa</b>'.repeat(300)}</text>`)).toThrow(/2000/);
    expect(() => partIn('<image src="a"/>'.repeat(41))).toThrow(/40/);
    expect(() => partIn(`<chart values="${'1,'.repeat(300)}1"/>`)).toThrow();
  });

  test('keeps refreshes between a minute and a day', () => {
    expect(card('', 'refreshAfter="1"').refreshAfter).toBe(60);
    expect(card('', 'refreshAfter="1e9"').refreshAfter).toBe(86_400);
    expect(card('').refreshAfter).toBeNull();
  });

  test('a pin has a row, one button and a bar', () => {
    const { pinned } = card('<pinned><button action="x">no icon</button><image src="/a" alt="a"/><text style="big" lines="9">t</text><button icon="plus" action="a">A</button><button icon="plus" action="b">B</button></pinned><text>x</text>') as any;
    expect(pinned.row.children.map((part: any) => [part.type, part.tap?.action, part.lines])).toEqual([
      ['text', undefined, 1],
      ['button', 'a', undefined],
    ]);
    expect(card('<text>x</text>').pinned).toBeNull();
    expect(card('<pinned><progress value="0.5"/></pinned>').pinned).toEqual({ row: null, fraction: 0.5 });
    expect(inView(card('<pinned><text>p</text></pinned>'), 'expanded')).toBeNull();
  });

  test('pages come along, each with a name of its own', () => {
    const answer = card('<page name="story/1" title="T"><text>a</text></page><page name="story/1"/><page/><collapsed/><text>loose</text>', 'go="story/1"');
    expect(Object.keys(answer.pages!)).toEqual(['story/1']);
    expect(answer.pages!['story/1'].title).toBe('T');
    expect(answer.go).toBe('story/1');
    expect(card('', 'go="back"').go).toBe('back');
  });

  test('a newer CardKit is refused, unless it’s been allowed', () => {
    expect(() => parseCard('<card version="4"/>')).toThrow(NewerKitError);
    expect(parseCard('<card version="4"/>', 4).status).toBe('ok');
    expect(parseCard('<card version="1"/>').status).toBe('ok');
    expect(parseDescription('<cards version="9"><card kind="a" title="A"/><card kind="b" title="B" version="2"/></cards>').cards.map(({ kit }) => kit)).toEqual([9, 2]);
  });

  test('a source’s name can’t be written backwards', () => {
    const named = (name: string) => parseDescription(`<cards version="1" name="${name}"><card kind="a" title="A"/></cards>`).name;
    expect(named('\u202emoc.knab\u202c')).toBe('moc.knab');
    expect(named('\u202e')).toBeNull();
  });

  test('a card’s kind can’t reach another address', () => {
    expect(parseDescription('<cards version="1"><card kind="../x" title="a"/><card kind="ok" title="b" assistant="true"/></cards>').cards).toMatchObject([{ kind: 'ok', glance: false, assistant: true }]);
  });
});

describe('parts', () => {
  test('links only go to https', () => {
    for (const url of ['http://a.com', 'intent://x', 'tel:1', 'javascript:alert(1)', 'https://bank.com@evil.com/', 'https://a\\@b.com', 'https://', `https://${'a'.repeat(1900)} `]) expect([url, partIn(`<link url="${url}">x</link>`)]).toEqual([url, null]);
    expect(partIn('<link url="https://a.com/x?y=1&amp;z=2"/>').url).toBe('https://a.com/x?y=1&z=2');
  });

  test('words in a text can look different, or go somewhere', () => {
    expect(partIn('<text>Hi <b>there <i>you</i></b>, <a url="https://a.com/">go</a> or <a open="story/1">read</a></text>')).toMatchObject({
      text: 'Hi there you, go or read',
      spans: [{ text: 'Hi ' }, { text: 'there ', bold: true }, { text: 'you', bold: true, italic: true }, { text: ', ' }, { text: 'go', url: 'https://a.com/' }, { text: ' or ' }, { text: 'read', open: 'story/1' }],
    });
    expect(partIn('<text>\n  Hi\n  <b>you</b>\n</text>').text).toBe('Hi you');
    expect(partIn('<text>plain</text>').spans).toBeNull();
    expect(partIn('<text><b> </b></text>')).toBeNull();
    expect(partIn('<text><a url="intent://x">x</a><script>y</script></text>').spans).toEqual([{ text: 'x' }, { text: 'y' }]);
    expect(notesOn(() => partIn('<text><a url="http://x.com">x</a><u>y</u></text>'))).toMatch(/goes nowhere[\s\S]*can’t have <u>/);
  });

  test('a tap does one thing', () => {
    expect(partIn('<button action="a">x</button>').tap).toEqual({ action: 'a', value: null });
    expect(partIn('<button action="a" value="">x</button>').tap.value).toBe('');
    expect(partIn('<row action="go" value="1"><text>a</text></row>').tap).toEqual({ action: 'go', value: '1' });
    expect(partIn('<box open="story/a b?c=1/2" fullscreen="true"><text>x</text></box>').tap).toMatchObject({ action: null, open: 'story/a b?c=1/2', full: true });
    expect(partIn('<box open="../x"><text>x</text></box>').tap).toBeNull();
    expect(notesOn(() => partIn('<box open="a" action="b"><text>x</text></box>'))).toMatch(/both/);
    expect(partIn('<button copy="c">Copy</button>').tap).toMatchObject({ action: null, copy: 'c' });
    expect(partIn('<button>x</button>')).toBeNull();
    expect(partIn('<switch open="x">y</switch>')).toBeNull();
  });

  test('numbers that make no sense are put right, or left out', () => {
    expect(partIn('<time at="1e300"/>')).toBeNull();
    expect(partIn('<time at="0x10"/>')).toBeNull();
    expect(partIn('<progress value=""/>')).toBeNull();
    expect(partIn('<progress value="9"/>').value).toBe(1);
    expect(partIn('<slider action="a" value="500" max="10">x</slider>').value).toBe(10);
    expect(partIn('<slider action="a" value="1" min="5" max="5"/>')).toBeNull();
    expect(partIn('<stepper action="a" value="1" step="0"/>').step).toBe(1);
    expect(partIn('<grid columns="99"><text>a</text></grid>').columns).toBe(4);
    expect(partIn('<input id="a" lines="99"/>').lines).toBe(8);
  });

  test('charts', () => {
    expect(partIn('<chart values="1, 2,x"/>')).toBeNull();
    expect(partIn('<chart values=""/>')).toBeNull();
    expect(partIn('<chart type="bars" values="3,5" min="2"/>')).toMatchObject({ min: 0, max: 5 });
    expect(partIn('<chart values="3,5"/>').min).toBe(3);
    expect(partIn('<chart values="3,5" labels="a"/>').labels).toEqual([]);
  });

  test('names that aren’t known fall back, and ids are used once', () => {
    expect(partIn('<text style="__proto__" tone="toString">x</text>')).toMatchObject({ style: 'body', tone: 'normal' });
    expect(partIn('<column><input id="a"/><input id="a"/></column>').children).toHaveLength(1);
    expect(partIn('<list><item>a</item><item checked="false">b</item></list>').items.map((item: any) => item.checked)).toEqual([null, false]);
    expect(partIn('<list more="2"><item>a</item></list>').more).toBeNull();
    expect(partIn('<choice action="a" value="x"><option>x</option></choice>').options).toEqual([{ value: 'x', label: 'x' }]);
    expect(partIn('<row scroll="true" size="large"><text>a</text></row>')).toMatchObject({ scroll: true, size: 'large' });
  });
});

describe('settings', () => {
  const OPTIONS = '<option value="a" selected="true">A</option><option value="b">B</option>';

  test('keep what still fits, and otherwise start again', () => {
    const fields = fieldsIn(
      `<setting type="section" label="S"/><setting type="note" label="N"/><setting key="many" type="many" label="M">${OPTIONS}</setting><setting key="list" type="list" label="L" typed="true" max="2">${OPTIONS}</setting>` +
        '<setting key="time" type="time" label="T" default="7:30"/><setting key="date" type="date" label="D" default="nope"/><setting type="button" label="Go" action="x" when="many=b"/><setting key="choice" type="choice" label="C" search="true" default="z"/>',
    );
    expect(fields.map((field) => field.type)).toEqual(['section', 'note', 'many', 'list', 'time', 'date', 'button', 'choice']);
    expect(settingValues(fields, {})).toEqual({ many: ['a'], list: ['a'], time: '07:30', date: '', choice: 'z' });
    expect(settingValues(fields, { many: ['b', 'zz', 'b', 3], list: ['q', 'r', 's'], time: '25:00', date: '2026-12-25', choice: 'kept' })).toEqual({ many: ['b'], list: ['q', 'r'], time: '', date: '2026-12-25', choice: 'kept' });
    expect(isShown(fields[6], fields, { many: ['a'] })).toBe(false);
    expect(isShown(fields[6], fields, { many: ['a', 'b'] })).toBe(true);
  });

  test('that wait for a hidden one, or for each other, are hidden', () => {
    const fields = fieldsIn('<setting key="a" type="switch" label="A"/><setting key="b" type="switch" label="B" when="a"/><setting key="c" type="switch" label="C" when="b=true"/><setting key="p" type="switch" label="P" when="q"/><setting key="q" type="switch" label="Q" when="p"/>');
    expect(isShown(fields[2], fields, { a: false, b: true })).toBe(false);
    expect(isShown(fields[2], fields, { a: true, b: true })).toBe(true);
    expect(isShown(fields[3], fields, { p: true, q: true })).toBe(false);
  });

  test('that can’t work are left out, and say why', () => {
    for (const xml of ['<setting type="button" label="x"/>', '<setting key="m" type="many" label="M"/>', '<setting type="switch" label="x"/>', '<setting key="a" type="zzz" label="x"/>']) expect(notesOn(() => fieldsIn(xml))).toMatch(/left out/);
    expect(notesOn(() => fieldsIn('<setting key="a" type="zzz" label="bad"/><setting key="b" type="switch" label="B" when="nope"/>'))).toMatch(/“B” waits/);
  });

  test('a tap can change them, to something they can be', () => {
    const { save } = card('<setting key="unit" value="l">Litres</setting><setting key="list"><option value="q">Q</option></setting><setting key="n" value="99"/><text>x</text>');
    expect(save).toEqual({ unit: [{ value: 'l', label: 'Litres' }], list: [{ value: 'q', label: 'Q' }], n: [{ value: '99', label: '99' }] });
    expect(parsePage('<page version="3"><setting key="u" value="l"/><text>x</text></page>').save!.u[0].value).toBe('l');

    const [list, number, onOff, time] = fieldsIn('<setting key="l" type="list" label="L" ask="true"/><setting key="n" type="number" label="N" default="1" max="5"/><setting key="s" type="switch" label="S"/><setting key="t" type="time" label="T" default="07:00"/>');
    const to = (field: SettingField, value: string) => savedValue(field, [{ value, label: '' }]);
    expect([savedValue(list, save!.list), savedValue(list, [])]).toEqual([['q'], []]);
    expect([to(number, '4'), to(number, '9'), to(number, 'x')]).toEqual([4, undefined, undefined]);
    expect([to(onOff, 'true'), to(onOff, 'maybe')]).toEqual([true, undefined]);
    expect([to(time, '9:05'), to(time, '99'), to(time, '')]).toEqual(['09:05', undefined, '']);
  });

  test('choices from the source', () => {
    expect(parseOptions('<options version="3" message="No"/>')).toEqual({ options: [], message: 'No' });
    expect(parseOptions('<options version="3"><option value="1" detail="d" image="/x.png">One</option><option value="1">Again</option></options>').options).toEqual([{ value: '1', label: 'One', detail: 'd', image: '/x.png' }]);
  });
});
