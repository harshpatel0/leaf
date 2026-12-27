/** The words Leaf Assistant knows, read out of the phone's own (Understander.kt) so there's one list of them. Writes made/phrases.json. */
const fs = require('fs');
const path = require('path');

const kotlin = fs.readFileSync(path.join(__dirname, '../../modules/assistant-module/android/src/main/java/expo/modules/assistantmodule/Understander.kt'), 'utf8');
/** What's between the brackets of a list, set or map. */
function inside(name) {
  const at = kotlin.search(new RegExp(`val ${name}\\b`));
  if (at < 0) throw new Error(`Understander.kt has no ${name} any more`);
  const [found] = /(?<=Of\()[\s\S]*?(?=\n {2}\)|\)\n)/.exec(kotlin.slice(at)) ?? [''];
  if (!found) throw new Error(`Couldn't read ${name} in Understander.kt`);
  return found;
}
const strings = (text) => [...text.matchAll(/"([^"]*)"/g)].map(([, one]) => one);
const pairs = (text) => [...text.matchAll(/"([^"]*)" to "([^"]*)"/g)].map(([, from, to]) => [from, to]);

const examples = [...inside('EXAMPLES').matchAll(/"(\w+)" to listOf\(([\s\S]*?)\n {4}\)/g)].map(([, intent, list]) => [intent, strings(list)]);
if (examples.length < 5) throw new Error('Couldn’t read the examples in Understander.kt');
fs.writeFileSync(path.join(__dirname, 'made/phrases.json'), JSON.stringify({
  examples, synonyms: pairs(inside('SYNONYMS')), contractions: pairs(inside('CONTRACTIONS')), padding: strings(inside('PADDING')),
  stop: strings(inside('STOP')), filler: strings(inside('FILLER')), genericNameWords: strings(inside('GENERIC_NAME_WORDS')),
}));
