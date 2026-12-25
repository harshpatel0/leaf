import { Glob } from 'bun';
import { expect } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { parseCard, viewOf, withNotes, type Part, type PartsView } from '../../src/external/format';

export const HERE = import.meta.dir;
export const ROOT = join(HERE, '../..');
export const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

// ------------------------------------------------------------------ reading answers

/** The one part (or column of parts) in a card with nothing else in it. */
export const partIn = (xml: string): any => viewOf(parseCard(`<card version="3">${xml}</card>`), 'expanded') as Part | null;
export const inView = (answer: any, view: PartsView): any => viewOf(answer, view);

/** Parses an answer that Leaf should have nothing to say about. */
export function clean<T>(xml: string, parse: (xml: string) => T): T {
  const { value, notes } = withNotes(() => parse(xml));
  expect(notes).toEqual([]);
  return value;
}

/** What Leaf would tell a card's maker about it. */
export const notesOn = (parse: () => unknown): string => withNotes(parse).notes.map((note) => note.text).join('\n');

export const event = (id: string, action: string, value: unknown = null, inputs = {}) => ({ ask: 'event', event: { id, action, value, inputs } });

/** The ```blocks``` of one language in a document. */
export const blocksIn = (path: string, language: string): string[] => [...read(path).matchAll(new RegExp('```' + language + '\\n([\\s\\S]*?)```', 'g'))].map((found) => found[1]);

/** The one that has `words` in it. */
export function blockWith(blocks: string[], words: string): string {
  const block = blocks.find((one) => one.includes(words));
  if (!block) throw new Error(`No sample has ${JSON.stringify(words)} in it any more`);
  return block;
}

// ------------------------------------------------------------------ other programs

const running = new Set<Bun.Subprocess>();
const folders: string[] = [];
process.on('exit', () => {
  for (const one of running) one.kill();
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

/** A folder that's gone when the tests are done. */
export function temporary(): string {
  const folder = mkdtempSync(join(tmpdir(), 'leaf-card-tests-'));
  folders.push(folder);
  return folder;
}

export async function run(command: string[], env: Record<string, string> = {}): Promise<{ code: number; out: string }> {
  const one = Bun.spawn(command, { env: { ...process.env, ...env }, cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
  const [out, problems] = await Promise.all([new Response(one.stdout).text(), new Response(one.stderr).text()]);
  return { code: await one.exited, out: out + problems };
}

export const checkCards = (address: string, key?: string) => run([process.execPath, 'tools/check-cards.ts', address], { LEAF_KEY: key ?? '' });

/** A port nothing else is using, for a program that can't pick its own. */
function freePort(): number {
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response() });
  const { port } = server;
  server.stop(true);
  return port!;
}

const venv = join(HERE, '.venv/bin/python');
const PYTHON = process.env.LEAF_PYTHON || (existsSync(venv) ? venv : 'python3');
const PYTHON_ENV = { PYTHONPATH: join(ROOT, 'tools/card-kits/python/src'), PYTHONDONTWRITEBYTECODE: '1' };
const canImport = (name: string) => {
  try {
    return Bun.spawnSync([PYTHON, '-c', `import ${name}`], { env: { ...process.env, ...PYTHON_ENV }, stderr: 'ignore' }).success;
  } catch {
    return false;
  }
};
/** What's here to test with. A test that needs what isn't is skipped, and says so. */
export const has = { python: canImport('leafcards'), cryptography: canImport('cryptography'), flask: canImport('flask') };

export const python = (args: string[]) => run([PYTHON, ...args], PYTHON_ENV);

/** Starts a Python server and waits until it answers. `args`: what to run, given its port. */
export async function pythonServer(args: (port: number) => string[]): Promise<string> {
  const port = freePort();
  const one = Bun.spawn([PYTHON, ...args(port)], { env: { ...process.env, ...PYTHON_ENV }, stdout: 'ignore', stderr: 'pipe' });
  running.add(one);
  const address = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (one.exitCode !== null) throw new Error(`The Python server stopped:\n${await new Response(one.stderr).text()}`);
    if (await fetch(address).then(() => true, () => false)) return address;
    await Bun.sleep(50);
  }
  throw new Error('The Python server never answered');
}

// ------------------------------------------------------------------ Kotlin

const firstOf = (folder: string | undefined, pattern: string): string | null => {
  if (!folder || !existsSync(folder)) return null;
  const found = [...new Glob(pattern).scanSync({ cwd: folder })].sort();
  return found.length > 0 ? join(folder, found[found.length - 1]) : null;
};

/** The Kotlin compiler that comes with Gradle, once an Android build has downloaded it. Null: something it needs isn't here. */
function findKotlin() {
  const gradle = process.env.GRADLE_USER_HOME || join(process.env.HOME ?? '', '.gradle');
  const compiler = firstOf(gradle, 'wrapper/dists/*/*/*/lib/kotlin-compiler-embeddable-*.jar');
  const trove = firstOf(gradle, 'caches/modules-2/files-2.1/org.jetbrains.intellij.deps/trove4j/*/*/trove4j-*[0-9].jar');
  const json = firstOf(gradle, 'caches/modules-2/files-2.1/org.json/json/*/*/json-*[0-9].jar');
  const android = firstOf(process.env.ANDROID_HOME, 'platforms/*/android.jar');
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin/java') : null;
  if (!compiler || !trove || !json || !android || !java || !existsSync(java)) return null;
  const lib = join(compiler, '..');
  const jars = [...new Glob('{kotlin-compiler-embeddable,kotlin-stdlib,kotlin-script-runtime,kotlin-reflect,kotlin-daemon-embeddable,kotlinx-coroutines-core,annotations}-*.jar').scanSync({ cwd: lib })].map((name) => join(lib, name));
  const standard = jars.find((jar) => /kotlin-stdlib-\d/.test(jar));
  return standard ? { java, compiler: [...jars, trove].join(delimiter), standard, json, android } : null;
}
export const kotlin = findKotlin();

const paths = (...all: string[]) => all.join(delimiter);

/** Compiles Kotlin, against Android itself or against the stand-ins in `android/`. */
export async function compileKotlin(sources: string[], against: string[], to: string): Promise<void> {
  const { java, compiler, standard } = kotlin!;
  const { code, out } = await run([java, '-Xmx1200m', '-cp', compiler, 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler', '-no-stdlib', '-no-reflect', '-nowarn', '-jvm-target', '17', '-d', to, '-classpath', paths(standard, ...against), ...sources]);
  if (code !== 0) throw new Error(`Kotlin didn’t compile:\n${out}`);
}

export type AskKotlin = (path: string, question: object, provider?: 'everything' | 'private', caller?: string) => Promise<string | null>;

/** Compiles Everything.kt with the kit and starts it. Throws, as the provider would, when a question goes wrong. */
export async function startKotlin(): Promise<AskKotlin> {
  const { java, standard, json } = kotlin!;
  const folder = temporary();
  const [fakes, classes] = [join(folder, 'android'), join(folder, 'classes')];
  const stand = [...new Glob('android/**/*.java').scanSync({ cwd: HERE })].map((name) => join(HERE, name));
  const { code, out } = await run([join(java, '../javac'), '-d', fakes, ...stand]);
  if (code !== 0) throw new Error(`The Android stand-ins didn’t compile:\n${out}`);
  await compileKotlin([join(ROOT, 'tools/card-kits/LeafCards.kt'), join(HERE, 'cards/Everything.kt')], [fakes, json], classes);

  const one = Bun.spawn([java, '-Xmx200m', '-Dfile.encoding=UTF-8', '-cp', paths(classes, fakes, json, standard), 'EverythingKt'], { stdin: 'pipe', stdout: 'pipe', stderr: 'inherit' });
  running.add(one);
  const reader = one.stdout.getReader();
  let waiting = '';
  const line = async () => {
    while (!waiting.includes('\n')) {
      const { done, value } = await reader.read();
      if (done) throw new Error('The Kotlin card stopped');
      waiting += new TextDecoder().decode(value);
    }
    const end = waiting.indexOf('\n');
    const got = waiting.slice(0, end).trim();
    waiting = waiting.slice(end + 1);
    return got;
  };
  const packed = (text: string) => Buffer.from(text).toString('base64');
  let turn: Promise<unknown> = Promise.resolve();
  return (path, question, provider = 'everything', caller = 'com.harshpatel.leaf') => {
    // One at a time: answers come back in the order they were asked for.
    const answer = turn.then(async () => {
      one.stdin.write(`${provider} ${caller} ${packed(path)} ${packed(JSON.stringify(question))}\n`);
      one.stdin.flush();
      const got = await line();
      if (got === 'error') throw new Error('The provider threw');
      return got === 'null' ? null : Buffer.from(got, 'base64').toString();
    });
    turn = answer.catch(() => {});
    return answer;
  };
}
