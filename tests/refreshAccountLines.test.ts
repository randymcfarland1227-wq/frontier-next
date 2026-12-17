import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAccountLines } from '../lib/refreshLog';

test('parses account lines into rows with a step', () => {
  assert.deepEqual(
    parseAccountLines('Affirm | Retry the chat | you\nKlarna | | done\n\nZip | Reply due 12/19 | Waiting on them\nPlain'),
    [
      { name: 'Affirm', next: 'Retry the chat', step: 'you' },
      { name: 'Klarna', step: 'done' },
      { name: 'Zip', next: 'Reply due 12/19', step: 'waiting' },
      { name: 'Plain' },
    ],
  );
});

test('blank text gives no rows', () => {
  assert.deepEqual(parseAccountLines('  \n'), []);
});
