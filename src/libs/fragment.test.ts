import { describe, expect, test } from '@jest/globals';
import { fragmentIsPointer } from './fragment.js';

describe('fragmentIsPointer', () => {
  test('should return true with empty string', () => {
    expect(fragmentIsPointer('')).toBe(true);
  });
  test('should return true with "/" prefixed strings', () => {
    expect(fragmentIsPointer('/dasd/asdasd')).toBe(true);
    expect(fragmentIsPointer('//"asdasd"')).toBe(true);
  });
  test('should return false with non pointers', () => {
    expect(fragmentIsPointer('1/dasd/asdasd')).toBe(false);
    expect(fragmentIsPointer('home//"asdasd"')).toBe(false);
  });
});
