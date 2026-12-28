// Copyright (c) 2026 Harsh Patel. MIT licence: ../LICENSE
/**
 * bun starter/admin.ts add sam       makes Sam's access key, and prints it once
 * bun starter/admin.ts connect sam   saves Sam's service token, typed here rather than in Leaf (for a server with no https)
 * bun starter/admin.ts remove sam    locks Sam out and forgets their sign-in
 */
import { add, connect, remove } from './accounts';
import { signIn } from './service';

const [command, person] = process.argv.slice(2);
if (command === 'add' && person) console.log(add(person));
else if (command === 'remove' && person) remove(person);
else if (command === 'connect' && person) {
  // Asked for, not an argument, so it isn't left in the shell's history. Sam should be the one typing it.
  const credential = await signIn(prompt(`${person}'s token:`) ?? '');
  if (!credential) throw new Error('The service didn’t take that');
  connect(person, credential);
} else console.log('add <name> | connect <name> | remove <name>');
