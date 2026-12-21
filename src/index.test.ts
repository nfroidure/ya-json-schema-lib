import { describe, expect, test } from '@jest/globals';
import * as module from './index.js';

describe('index.js', () => {
  test('should export all tools', () => {
    expect(Object.keys(module)).toMatchInlineSnapshot(`
     [
       "cleanup",
       "collectUsedReferences",
       "dereference",
       "fragmentIsPointer",
       "normalizeReference",
       "parseReference",
       "stringifyReference",
     ]
    `);
  });
});
