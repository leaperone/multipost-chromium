import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { dataDirectory, records } from './driver.mjs';

test('the pipe preserves UTF-8, events and replies across arbitrary byte boundaries', async () => {
  const input = [{ id: 2, result: { title: '工作' } }, { method: 'Runtime.bindingCalled', sessionId: 'page' }, { id: 1 }];
  const bytes = Buffer.from(input.map(msg => JSON.stringify(msg) + '\0').join(''));
  for (let cut = 1; cut <= bytes.length; cut++) {
    const stream = Readable.from([bytes.subarray(0, cut), bytes.subarray(cut)]);
    assert.deepEqual(await Array.fromAsync(records(stream)), input);
  }
});

test('rejects an incomplete or malformed pipe record', async () => {
  for (const invalid of ['{"id":1}', 'oops\0']) {
    await assert.rejects(Array.fromAsync(records(Readable.from([Buffer.from(invalid)]))));
  }
});

test('data directories stay under the build root', () => {
  for (const value of ['..', '../anything', '.', 'a/b', '']) {
    assert.throws(() => dataDirectory(value), /Invalid data directory/);
  }
});
