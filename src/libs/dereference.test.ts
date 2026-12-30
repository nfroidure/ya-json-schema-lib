import { describe, expect, test } from '@jest/globals';
import { unwrap } from 'zresult';
import { dereference, type DereferenceOptions } from './dereference.js';
import { type JsonValue } from 'type-fest';

const baseURI = 'urn:test:schema';

async function dereferenceValue(
  root: Parameters<typeof dereference>[1],
  circular: DereferenceOptions['circular'] = 'ignore',
) {
  return dereference({ baseURI, circular }, root);
}

describe('dereference', () => {
  test.each([
    ['boolean', false],
    ['string', ''],
    ['number', 0],
    ['null', null],
  ])('should preserve %s values', async (_label, value) => {
    expect(unwrap(await dereferenceValue(value))).toEqual(value);
  });

  test('should dereference arrays', async () => {
    const root = {
      definition: { type: 'string' },
      values: [{ $ref: '#/definition' }, 1, false, null],
    };

    expect(unwrap(await dereferenceValue(root))).toEqual({
      definition: { type: 'string' },
      values: [{ type: 'string' }, 1, false, null],
    });
  });

  test('should avoid to threat an undefined property value as a JSON value', async () => {
    const root = {
      definition: { type: 'string', description: undefined },
      values: [{ $ref: '#/definition' }, 1, false, null],
    };

    expect(await dereferenceValue(root as unknown as JsonValue))
      .toMatchInlineSnapshot(`
     {
       "error": [YError: E_BAD_JSON_VALUE ([null]): E_BAD_JSON_VALUE],
       "ok": false,
     }
    `);
  });

  test('should dereference an object and merge sibling properties', async () => {
    const root = {
      definition: { type: 'string', title: 'Original' },
      value: { $ref: '#/definition', title: 'Overridden' },
    };

    expect(unwrap(await dereferenceValue(root))).toEqual({
      definition: { type: 'string', title: 'Original' },
      value: { type: 'string', title: 'Overridden' },
    });
  });

  test('should dereference nested references', async () => {
    const root = {
      stringType: { type: 'string' },
      wrapper2: { $ref: '#/stringType' },
      wrapper: { $ref: '#/wrapper2' },
      value: { $ref: '#/wrapper' },
    };

    expect(unwrap(await dereferenceValue(root))).toEqual({
      stringType: { type: 'string' },
      wrapper: { type: 'string' },
      wrapper2: { type: 'string' },
      value: { type: 'string' },
    });
  });

  test('should support references to arrays', async () => {
    const root = {
      definitions: ['a', 'b'],
      value: { $ref: '#/definitions' },
    };

    expect(unwrap(await dereferenceValue(root))).toEqual({
      definitions: ['a', 'b'],
      value: ['a', 'b'],
    });
  });

  test('should support references to primitive values', async () => {
    const root = {
      title: '',
      value: { $ref: '#/title' },
    };

    expect(unwrap(await dereferenceValue(root))).toEqual({
      title: '',
      value: '',
    });
  });

  test('should reject external references', async () => {
    const result = await dereferenceValue({
      value: { $ref: 'urn:other:schema#/definition' },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('E_UNSUPPORTED_EXTERNAL_REF');
      expect(result.error.debug).toEqual(['urn:other:schema#/definition']);
    }
  });

  test('should reject non-pointer fragments', async () => {
    const result = await dereferenceValue({
      value: { $ref: '#name' },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('E_UNSUPPORTED_FRAGMENT');
    }
  });

  test('should reject invalid JSON pointers', async () => {
    const result = await dereferenceValue({
      value: { $ref: '#/missing' },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('E_JSON_POINTER_QUERY_FAILURE');
    }
  });

  test('should fail on circular references in error mode', async () => {
    const root = { node: { $ref: '#/node' } };
    const result = await dereference({ baseURI, circular: 'error' }, root);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('E_CIRCULAR_REF');
    }
  });

  test('should repeat circular references in depth mode', async () => {
    const root = {
      leaf: {
        value: '$value',
      },
      node: { oneOf: [{ $ref: '#/branch' }, { $ref: '#/leaf' }] },
      branch: {
        leftNode: { $ref: '#/node' },
        rightNode: { $ref: '#/node' },
      },
    };

    expect(unwrap(await dereferenceValue(root, 2))).toMatchInlineSnapshot(`
     {
       "branch": {
         "leftNode": {
           "oneOf": [
             {
               "leftNode": {
                 "oneOf": [
                   {
                     "leftNode": true,
                     "rightNode": true,
                   },
                   {
                     "value": "$value",
                   },
                 ],
               },
               "rightNode": {
                 "oneOf": [
                   {
                     "leftNode": true,
                     "rightNode": true,
                   },
                   {
                     "value": "$value",
                   },
                 ],
               },
             },
             {
               "value": "$value",
             },
           ],
         },
         "rightNode": {
           "oneOf": [
             {
               "leftNode": {
                 "oneOf": [
                   {
                     "leftNode": true,
                     "rightNode": true,
                   },
                   {
                     "value": "$value",
                   },
                 ],
               },
               "rightNode": {
                 "oneOf": [
                   {
                     "leftNode": true,
                     "rightNode": true,
                   },
                   {
                     "value": "$value",
                   },
                 ],
               },
             },
             {
               "value": "$value",
             },
           ],
         },
       },
       "leaf": {
         "value": "$value",
       },
       "node": {
         "oneOf": [
           {
             "leftNode": {
               "oneOf": [
                 {
                   "leftNode": {
                     "oneOf": [
                       true,
                       {
                         "value": "$value",
                       },
                     ],
                   },
                   "rightNode": {
                     "oneOf": [
                       true,
                       {
                         "value": "$value",
                       },
                     ],
                   },
                 },
                 {
                   "value": "$value",
                 },
               ],
             },
             "rightNode": {
               "oneOf": [
                 {
                   "leftNode": {
                     "oneOf": [
                       true,
                       {
                         "value": "$value",
                       },
                     ],
                   },
                   "rightNode": {
                     "oneOf": [
                       true,
                       {
                         "value": "$value",
                       },
                     ],
                   },
                 },
                 {
                   "value": "$value",
                 },
               ],
             },
           },
           {
             "value": "$value",
           },
         ],
       },
     }
    `);
  });

  test('should repeat circular references in depth mode (1)', async () => {
    const root = {
      leaf: {
        value: '$value',
      },
      node: { oneOf: [{ $ref: '#/branch' }, { $ref: '#/leaf' }] },
      branch: {
        leftNode: { $ref: '#/node' },
        rightNode: { $ref: '#/node' },
      },
    };

    expect(unwrap(await dereferenceValue(root, 1))).toMatchInlineSnapshot(`
     {
       "branch": {
         "leftNode": {
           "oneOf": [
             {
               "leftNode": true,
               "rightNode": true,
             },
             {
               "value": "$value",
             },
           ],
         },
         "rightNode": {
           "oneOf": [
             {
               "leftNode": true,
               "rightNode": true,
             },
             {
               "value": "$value",
             },
           ],
         },
       },
       "leaf": {
         "value": "$value",
       },
       "node": {
         "oneOf": [
           {
             "leftNode": {
               "oneOf": [
                 true,
                 {
                   "value": "$value",
                 },
               ],
             },
             "rightNode": {
               "oneOf": [
                 true,
                 {
                   "value": "$value",
                 },
               ],
             },
           },
           {
             "value": "$value",
           },
         ],
       },
     }
    `);
  });

  test('should fail with bad depth (0)', async () => {
    const root = { node: { $ref: '#/node', description: 'self' } };

    expect(await dereferenceValue(root, 0)).toMatchInlineSnapshot(`
     {
       "error": [YError: E_BAD_DEREFERENCE_CIRCULAR_OPTION ([0]): E_BAD_DEREFERENCE_CIRCULAR_OPTION],
       "ok": false,
     }
    `);
  });

  test('should fail with bad depth (Infinity)', async () => {
    const root = { node: { $ref: '#/node', description: 'self' } };

    expect(await dereferenceValue(root, Infinity)).toMatchInlineSnapshot(`
     {
       "error": [YError: E_BAD_DEREFERENCE_CIRCULAR_OPTION ([null]): E_BAD_DEREFERENCE_CIRCULAR_OPTION],
       "ok": false,
     }
    `);
  });

  test('should fail with bad depth (Float)', async () => {
    const root = { node: { $ref: '#/node', description: 'self' } };

    expect(await dereferenceValue(root, 1.5)).toMatchInlineSnapshot(`
     {
       "error": [YError: E_BAD_DEREFERENCE_CIRCULAR_OPTION ([1.5]): E_BAD_DEREFERENCE_CIRCULAR_OPTION],
       "ok": false,
     }
    `);
  });

  test('should preserve circular references in ignore mode', async () => {
    const root = { node: { $ref: '#/node', description: 'self' } };

    expect(unwrap(await dereferenceValue(root, 'ignore'))).toEqual(root);
  });

  test('should replace $ref of circular references by given schema', async () => {
    const root = { node: { $ref: '#/node', description: 'self' } };

    expect(unwrap(await dereferenceValue(root, false))).toEqual({
      node: false,
    });
  });

  test('should replace $ref of circular references by composing object schemas', async () => {
    const root = { node: { $ref: '#/node', description: 'self' } };

    expect(unwrap(await dereferenceValue(root, { type: 'object' }))).toEqual({
      node: { description: 'self', type: 'object' },
    });
  });

  test('should keep reference chains isolated between sibling branches', async () => {
    const root = {
      definitions: {
        a: { $ref: '#/definitions/b' },
        b: { type: 'number' },
      },
      first: { $ref: '#/definitions/a' },
      second: { $ref: '#/definitions/a' },
    };

    expect(unwrap(await dereferenceValue(root))).toEqual({
      definitions: {
        a: { type: 'number' },
        b: { type: 'number' },
      },
      first: { type: 'number' },
      second: { type: 'number' },
    });
  });
});
