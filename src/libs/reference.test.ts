import { describe, expect, test } from '@jest/globals';
import { collectUsedReferences, parseReference } from './reference.js';
import { unwrap } from 'zresult';

describe('parseReference', () => {
  test('should work with empty string', () => {
    expect(
      unwrap(parseReference('', 'file://my/base/file#/an/unused/fragment')),
    ).toMatchInlineSnapshot(`
     {
       "fragment": "",
       "uri": "file://my/base/file",
     }
    `);
  });

  test('should work with empty fragment', () => {
    expect(
      unwrap(parseReference('#', 'file://my/base/file#/an/unused/fragment')),
    ).toMatchInlineSnapshot(`
     {
       "fragment": "",
       "uri": "file://my/base/file",
     }
    `);
  });

  test('should work with URI only', () => {
    expect(
      unwrap(
        parseReference(
          'file://my/other/file',
          'file://my/base/file#/an/unused/fragment',
        ),
      ),
    ).toMatchInlineSnapshot(`
     {
       "fragment": "",
       "uri": "file://my/other/file",
     }
    `);
  });

  test('should work with fragment only', () => {
    expect(
      unwrap(
        parseReference('#/yop/ee', 'file://my/base/file#/an/unused/fragment'),
      ),
    ).toMatchInlineSnapshot(`
     {
       "fragment": "/yop/ee",
       "uri": "file://my/base/file",
     }
    `);
  });

  test('should work with full ref', () => {
    expect(
      unwrap(
        parseReference(
          'file://my/file#/yop/ee',
          'file://my/base/file#/an/unused/fragment',
        ),
      ),
    ).toMatchInlineSnapshot(`
     {
       "fragment": "/yop/ee",
       "uri": "file://my/file",
     }
    `);
  });

  test('should work with relative URI', () => {
    expect(
      unwrap(
        parseReference(
          './file#/yop/ee',
          'file://my/base/file#/an/unused/fragment',
        ),
      ),
    ).toMatchInlineSnapshot(`
     {
       "fragment": "/yop/ee",
       "uri": "file://my/base/file",
     }
    `);
  });
});

describe('collectUsedReferences', () => {
  const baseURI = 'urn:test:schema';

  test('should collect no references from primitive roots', async () => {
    await expect(collectUsedReferences({ baseURI }, 'text')).resolves.toEqual({
      ok: true,
      value: [],
    });
  });

  test('should collect a local pointer reference', async () => {
    const root = {
      definition: { type: 'string' },
      value: { $ref: '#/definition' },
    };

    expect(unwrap(await collectUsedReferences({ baseURI }, root))).toEqual([
      'urn:test:schema#%2Fdefinition',
    ]);
  });

  test('should traverse referenced objects and collect nested references', async () => {
    const root = {
      a: { $ref: '#/b' },
      b: { $ref: '#/c' },
      c: { type: 'number' },
    };

    expect(
      unwrap(
        await collectUsedReferences({ baseURI }, root, { $ref: '#/a' }),
      ),
    ).toEqual([
      'urn:test:schema#%2Fa',
      'urn:test:schema#%2Fb',
      'urn:test:schema#%2Fc',
    ]);
  });

  test('should deduplicate repeated references', async () => {
    const root = {
      definition: { type: 'string' },
      first: { $ref: '#/definition' },
      second: { $ref: '#/definition' },
    };

    expect(unwrap(await collectUsedReferences({ baseURI }, root))).toEqual([
      'urn:test:schema#%2Fdefinition',
    ]);
  });

  test('should traverse arrays and falsy values', async () => {
    const root = {
      definition: { type: 'string' },
      values: [
        { $ref: '#/definition' },
        false,
        0,
        '',
        null,
      ],
    };

    expect(unwrap(await collectUsedReferences({ baseURI }, root))).toEqual([
      'urn:test:schema#%2Fdefinition',
    ]);
  });

  test('should normalize and collect relative references', async () => {
    const root = {
      definition: { type: 'string' },
      value: { $ref: '#/definition' },
    };

    expect(
      unwrap(
        await collectUsedReferences(
          { baseURI: 'urn:test:schema' },
          root,
          { $ref: '#/definition' },
        ),
      ),
    ).toEqual(['urn:test:schema#%2Fdefinition']);
  });

  test('should respect initially supplied used references', async () => {
    const root = {
      definition: { type: 'string' },
      value: { $ref: '#/definition' },
    };

    expect(
      unwrap(
        await collectUsedReferences(
          { baseURI },
          root,
          root,
          ['urn:test:schema#%2Fdefinition'],
        ),
      ),
    ).toEqual(['urn:test:schema#%2Fdefinition']);
  });

  test('should stop circular reference traversal', async () => {
    const root = { node: { $ref: '#/node' } };

    expect(unwrap(await collectUsedReferences({ baseURI }, root))).toEqual([
      'urn:test:schema#%2Fnode',
    ]);
  });

  test('should reject external references', async () => {
    const result = await collectUsedReferences(
      { baseURI },
      { value: { $ref: 'urn:other:schema#/definition' } },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('E_UNSUPPORTED_EXTERNAL_REF');
      expect(result.error.debug).toEqual(['urn:other:schema#/definition']);
    }
  });

  test('should reject non-pointer fragments', async () => {
    const result = await collectUsedReferences(
      { baseURI },
      { value: { $ref: '#name' } },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('E_UNSUPPORTED_FRAGMENT');
    }
  });

  test('should reject missing JSON pointers', async () => {
    const result = await collectUsedReferences(
      { baseURI },
      { value: { $ref: '#/missing' } },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('E_JSON_POINTER_QUERY_FAILURE');
    }
  });

  test('should reject malformed reference URIs', async () => {
    const result = await collectUsedReferences(
      { baseURI },
      { value: { $ref: '#/%E0%A4%A' } },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('E_BAD_REF_URI');
    }
  });
});
