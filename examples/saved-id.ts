/**
 * One id per order, made once and kept in a file, for the examples that trade.
 *
 * The API places an order once per id. An id made afresh on every run would
 * make each run a new order, so a program that is started again after a crash,
 * or after a lost answer, must send the id it saved. Yours may keep it in a
 * database; what matters is that it is saved before the first call.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The id of the order called `name`: the saved one, or a new one saved now. */
export function savedId(name: string): string {
  const dir = join(homedir(), '.kash-orders');
  const file = join(dir, name);
  mkdirSync(dir, { recursive: true });
  if (!existsSync(file)) writeFileSync(file, crypto.randomUUID(), { flag: 'wx' });
  return readFileSync(file, 'utf8').trim();
}
