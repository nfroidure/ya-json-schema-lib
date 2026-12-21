import { describe, expect, test } from '@jest/globals';
import { unwrap } from 'zresult';
import { cleanup } from './cleanup.js';

const baseURI = 'urn:test:schema';

async function cleanupValue(
  root: Parameters<typeof cleanup>[2],
  node: Parameters<typeof cleanup>[3] = root,
  definitionsPointers: Parameters<typeof cleanup>[1] = ['/$defs', '/definitions'],
) {
  return cleanup({ baseURI }, definitionsPointers, root, node);
}

describe('cleanup', () => {
  test('should remove unused $defs', async () => {
    const root = {
      $defs: {
        Used: { type: 'string' },
        Unused: { type: 'number' },
      },
      value: { $ref: '#/$defs/Used' },
    };

    expect(unwrap(await cleanupValue(root))).toEqual({
      $defs: {
        Used: { type: 'string' },
      },
      value: { $ref: '#/$defs/Used' },
    });
  });

  test('should remove unused definitions', async () => {
    const root = {
      definitions: {
        Used: { type: 'boolean' },
        Unused: { type: 'number' },
      },
      value: { $ref: '#/definitions/Used' },
    };

    expect(unwrap(await cleanupValue(root))).toEqual({
      definitions: {
        Used: { type: 'boolean' },
      },
      value: { $ref: '#/definitions/Used' },
    });
  });

  test('should preserve transitive references', async () => {
    const root = {
      $defs: {
        Wrapper: { $ref: '#/$defs/Inner' },
        Inner: { type: 'string' },
        Unused: { type: 'number' },
      },
      value: { $ref: '#/$defs/Wrapper' },
    };

    expect(unwrap(await cleanupValue(root))).toEqual({
      $defs: {
        Wrapper: { $ref: '#/$defs/Inner' },
        Inner: { type: 'string' },
      },
      value: { $ref: '#/$defs/Wrapper' },
    });
  });

  test('should clean based on a supplied node', async () => {
    const root = {
      $defs: {
        Used: { type: 'string' },
        Unused: { type: 'number' },
      },
      first: { $ref: '#/$defs/Unused' },
      second: { $ref: '#/$defs/Used' },
    };

    expect(
      unwrap(await cleanupValue(root, root.second)),
    ).toEqual({
      $defs: {
        Used: { type: 'string' },
      },
      first: { $ref: '#/$defs/Unused' },
      second: { $ref: '#/$defs/Used' },
    });
  });

  test('should support custom definitions pointers', async () => {
    const root = {
      components: {
        schemas: {
          Used: { type: 'string' },
          Unused: { type: 'number' },
        },
      },
      value: { $ref: '#/components/schemas/Used' },
    };

    expect(
      unwrap(
        await cleanupValue(
          root,
          root,
          ['/components/schemas'],
        ),
      ),
    ).toEqual({
      components: {
        schemas: {
          Used: { type: 'string' },
        },
      },
      value: { $ref: '#/components/schemas/Used' },
    });
  });

  test('should handle escaped definition names', async () => {
    const root = {
      $defs: {
        'a/b': { type: 'string' },
        'a~b': { type: 'number' },
        'unused': { type: 'boolean' },
      },
      values: [
        { $ref: '#/$defs/a~1b' },
        { $ref: '#/$defs/a~0b' },
      ],
    };

    expect(unwrap(await cleanupValue(root))).toEqual({
      $defs: {
        'a/b': { type: 'string' },
        'a~b': { type: 'number' },
      },
      values: [
        { $ref: '#/$defs/a~1b' },
        { $ref: '#/$defs/a~0b' },
      ],
    });
  });

  test('should remove all definitions for primitive nodes', async () => {
    const root = {
      $defs: {
        A: { type: 'string' },
        B: { type: 'number' },
      },
    };

    expect(unwrap(await cleanupValue(root, 'text'))).toEqual({
      $defs: {},
    });
  });

  test('should leave the input root unchanged', async () => {
    const root = {
      $defs: {
        Used: { type: 'string' },
        Unused: { type: 'number' },
      },
      value: { $ref: '#/$defs/Used' },
    };

    unwrap(await cleanupValue(root));

    expect(root).toEqual({
      $defs: {
        Used: { type: 'string' },
        Unused: { type: 'number' },
      },
      value: { $ref: '#/$defs/Used' },
    });
  });

  test('should ignore missing definitions containers', async () => {
    const root = { value: { type: 'string' } };

    expect(unwrap(await cleanupValue(root))).toEqual(root);
  });

  test('should ignore definition containers that are not objects', async () => {
    const root = {
      $defs: null,
      definitions: ['one', 'two'],
      value: { type: 'string' },
    };

    expect(unwrap(await cleanupValue(root))).toEqual(root);
  });

  test('should reject external references', async () => {
    const result = await cleanupValue({
      $defs: { Used: { type: 'string' } },
      value: { $ref: 'urn:other:schema#/Used' },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('E_UNSUPPORTED_EXTERNAL_REF');
      expect(result.error.debug).toEqual(['urn:other:schema#/Used']);
    }
  });

  test('should reject non-pointer fragments', async () => {
    const result = await cleanupValue({
      $defs: { Used: { type: 'string' } },
      value: { $ref: '#Used' },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('E_UNSUPPORTED_FRAGMENT');
    }
  });

  test('should reject missing JSON pointers', async () => {
    const result = await cleanupValue({
      $defs: { Used: { type: 'string' } },
      value: { $ref: '#/$defs/Missing' },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('E_JSON_POINTER_QUERY_FAILURE');
    }
  });

  test('should reject malformed reference URIs', async () => {
    const result = await cleanupValue({
      value: { $ref: '#/%E0%A4%A' },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('E_BAD_REF_URI');
    }
  });
});
