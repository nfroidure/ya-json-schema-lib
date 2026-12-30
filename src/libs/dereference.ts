import { type JsonObject, type JsonValue } from 'type-fest';
import { parseReference, stringifyReference } from './reference.js';
import { get } from 'ya-json-pointer';
import { fragmentIsPointer } from './fragment.js';
import { fail, ok, type Result } from 'zresult';
import { YError } from 'yerror';
import fastURI from 'fast-uri';
import { type JSONSchema } from 'ya-json-schema-types';

export interface JsonSchemaDereferenceErrorRegistry {
  /** Thrown when a circular ref exists */
  E_CIRCULAR_REF: [ref: string, visited: string[]];

  /** Thrown when a circular depth is not finite or less than 1 */
  E_BAD_DEREFERENCE_CIRCULAR_OPTION: [depth: number];
}

declare module 'yerror' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface YErrorRegistry extends JsonSchemaDereferenceErrorRegistry {}
}

export type DereferenceResult = Result<
  JsonValue,
  | YError<'E_BAD_DEREFERENCE_CIRCULAR_OPTION'>
  | YError<'E_BAD_REF_URI'>
  | YError<'E_UNSUPPORTED_FRAGMENT'>
  | YError<'E_UNSUPPORTED_EXTERNAL_REF'>
  | YError<'E_JSON_POINTER_BAD_TOKEN'>
  | YError<'E_JSON_POINTER_INVALID'>
  | YError<'E_CIRCULAR_REF'>
  | YError<'E_JSON_POINTER_QUERY_FAILURE'>
  | YError<'E_BAD_JSON_VALUE'>
>;

export interface DereferenceOptions {
  baseURI: string;
  circular: 'error' | 'ignore' | JSONSchema | number;
}

// Required since Fast URI is still CommonJS...
// See https://github.com/fastify/fast-uri/issues/246
const { equal } = fastURI;

/** Dereference all $ref
 * Note that using this function with circular to something
 *  else that 'ignore' or 'error' on JSONSchema leads to
 *  security issues since the original schema ain't
 *  validated safely. You should only use it for bloated
 *  clients / tools that doesn't support recursivity
 *  and never trust data validated with those schemas.
 */
export async function dereference(
  options: DereferenceOptions = { circular: 'ignore', baseURI: 'urn:unknown' },
  root: JsonValue,
  node?: JsonValue,
): Promise<DereferenceResult> {
  if (
    typeof options.circular === 'number' &&
    (options.circular < 1 ||
      !Number.isInteger(options.circular) ||
      !Number.isFinite(options.circular))
  ) {
    return fail('E_BAD_DEREFERENCE_CIRCULAR_OPTION', [options.circular]);
  }
  if (
    typeof root === 'undefined' ||
    typeof root === 'function' ||
    typeof root === 'symbol' ||
    typeof root === 'bigint'
  ) {
    return fail('E_BAD_JSON_VALUE', [root]);
  }

  return await _dereference(options, root, node ?? root, []);
}

async function _dereference(
  options: DereferenceOptions,
  root: JsonValue,
  node: JsonValue,
  parentsReferences: string[],
): Promise<DereferenceResult> {
  if (
    typeof node === 'undefined' ||
    typeof node === 'function' ||
    typeof node === 'symbol' ||
    typeof node === 'bigint'
  ) {
    return fail('E_BAD_JSON_VALUE', [node]);
  }

  if (
    typeof node === 'boolean' ||
    typeof node === 'string' ||
    typeof node === 'number'
  ) {
    return ok(node);
  }

  if (node instanceof Array) {
    const newNode = [];

    for (const item of node) {
      const result = await _dereference(options, root, item, parentsReferences);

      if (!result.ok) {
        return result;
      }

      newNode.push(result.value);
    }
    return ok(newNode);
  }

  if (node === null) {
    return ok(node);
  }

  const nodeHasRef = '$ref' in node && typeof node.$ref === 'string';
  let dereferencedNode: JsonValue | undefined = undefined;
  let preserveCircularReference = false;

  // Second check is just here for type checking
  if (nodeHasRef && typeof node.$ref === 'string') {
    const parseResult = parseReference(node.$ref, options.baseURI);

    if (!parseResult.ok) {
      return parseResult;
    }

    const ref = stringifyReference(parseResult.value);
    const shouldEndCircularLoop =
      parentsReferences.includes(ref) &&
      (typeof options.circular !== 'number' ||
        parentsReferences.filter((aRef) => aRef === ref).length >=
          options.circular);

    if (shouldEndCircularLoop) {
      if (options.circular === 'error') {
        return fail('E_CIRCULAR_REF', [ref, parentsReferences]);
      } else if (options.circular === 'ignore') {
        preserveCircularReference = true;
      } else if (typeof options.circular === 'number') {
        dereferencedNode = true;
      } else {
        dereferencedNode = options.circular as JsonValue;
      }
    } else {
      if (!equal(parseResult.value.uri, options.baseURI)) {
        return fail('E_UNSUPPORTED_EXTERNAL_REF', [node.$ref]);
      }

      const fragment = parseResult.value.fragment;

      if (!fragmentIsPointer(fragment)) {
        return fail('E_UNSUPPORTED_FRAGMENT', [node.$ref]);
      }

      const lookupResult = get(root, fragment);

      if (!lookupResult.ok) {
        return lookupResult;
      }

      const referencedObject = lookupResult.value;

      const result = await _dereference(options, root, referencedObject, [
        ...parentsReferences,
        ref,
      ]);

      if (!result.ok) {
        return result;
      }

      dereferencedNode = result.value;
    }
  }

  let newNode: JsonObject = {};

  if (dereferencedNode === null) {
    return ok(dereferencedNode);
  } else if (dereferencedNode instanceof Array) {
    return ok(dereferencedNode);
  } else if (typeof dereferencedNode === 'object') {
    newNode = dereferencedNode;
  } else if (typeof dereferencedNode !== 'undefined') {
    return ok(dereferencedNode);
  }

  const keys = Object.keys(node);

  for (const key of keys) {
    if (key === '$ref' && !preserveCircularReference) {
      continue;
    }

    const result = await _dereference(
      options,
      root,
      node[key],
      parentsReferences,
    );

    if (!result.ok) {
      return result;
    }

    newNode[key] = result.value;
  }
  return ok(newNode);
}
