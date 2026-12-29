import { fail, failWith, ok, type Result } from 'zresult';
import {
  type JsonSchemaReference,
  type ParsedJsonSchemaReference,
} from './types.js';
import { YError } from 'yerror';
import { type AnyFunction, type JsonValue } from 'type-fest';
import { get } from 'ya-json-pointer';
import { fragmentIsPointer } from './fragment.js';
import fastURI from 'fast-uri';

export interface JsonSchemaReferenceErrorRegistry {
  /** Thrown when a ref is made of a bad URI */
  E_BAD_REF_URI: [ref: string];

  /** Thrown when a ref is external URI */
  E_UNSUPPORTED_EXTERNAL_REF: [ref: string];

  /** Thrown when a ref has non JSON pointer fragment */
  E_UNSUPPORTED_FRAGMENT: [ref: string];

  /** Thrown when a JSON has forbidden values */
  E_BAD_JSON_VALUE: [node: AnyFunction | symbol | bigint | undefined];
}

declare module 'yerror' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface YErrorRegistry extends JsonSchemaReferenceErrorRegistry {}
}

// Required since Fast URI is still CommonJS...
// See https://github.com/fastify/fast-uri/issues/246
const { equal, resolve } = fastURI;

export function parseReference(
  ref: JsonSchemaReference,
  baseURI: string,
): Result<ParsedJsonSchemaReference, YError<'E_BAD_REF_URI'>> {
  try {
    const parts = ref.split('#');
    const uri = parts[0] ?? '';
    const fragment = decodeURIComponent(parts.slice(1).join('#') ?? '');
    const absoluteURI = resolve(baseURI, uri);

    return ok({ uri: absoluteURI, fragment });
  } catch (err) {
    return failWith(YError.wrap(err, 'E_BAD_REF_URI', [ref]));
  }
}

export function stringifyReference(
  parsedRef: ParsedJsonSchemaReference,
): JsonSchemaReference {
  return `${parsedRef.uri}#${encodeURIComponent(parsedRef.fragment)}`;
}

export function normalizeReference(ref: JsonSchemaReference, baseURI: string) {
  const result = parseReference(ref, baseURI);

  if (!result.ok) {
    return result;
  }

  return stringifyReference(result.value);
}

export type CollectUsedReferencesResult = Result<
  JsonSchemaReference[],
  | YError<'E_BAD_REF_URI'>
  | YError<'E_UNSUPPORTED_FRAGMENT'>
  | YError<'E_UNSUPPORTED_EXTERNAL_REF'>
  | YError<'E_JSON_POINTER_BAD_TOKEN'>
  | YError<'E_JSON_POINTER_INVALID'>
  | YError<'E_JSON_POINTER_QUERY_FAILURE'>
  | YError<'E_BAD_JSON_VALUE'>
>;
export interface CollectUsedReferencesOptions {
  baseURI: string;
}

/** Collect all really used references in a JSON
 * using references */
export async function collectUsedReferences(
  options: CollectUsedReferencesOptions = { baseURI: 'urn:unknown' },
  root: JsonValue,
  node: JsonValue = root,
  usedReferences: string[] = [],
): Promise<CollectUsedReferencesResult> {
  if (
    typeof root === 'undefined' ||
    typeof root === 'function' ||
    typeof root === 'symbol' ||
    typeof root === 'bigint'
  ) {
    return fail('E_BAD_JSON_VALUE', [root]);
  }

  return _collectUsedReferences(options, root, node ?? root, usedReferences);
}

async function _collectUsedReferences(
  options: CollectUsedReferencesOptions,
  root: JsonValue,
  node: JsonValue,
  usedReferences: string[],
): Promise<CollectUsedReferencesResult> {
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
    return ok(usedReferences);
  }

  if (node instanceof Array) {
    for (const item of node) {
      const result = await _collectUsedReferences(
        options,
        root,
        item,
        usedReferences,
      );

      if (!result.ok) {
        return result;
      }

      usedReferences = result.value;
    }
    return ok(usedReferences);
  }

  if (node === null) {
    return ok(usedReferences);
  }
  const keys = Object.keys(node);

  if ('$ref' in node && typeof node.$ref === 'string') {
    const parseResult = parseReference(node.$ref, options.baseURI);

    if (!parseResult.ok) {
      return parseResult;
    }

    if (!equal(parseResult.value.uri, options.baseURI)) {
      return fail('E_UNSUPPORTED_EXTERNAL_REF', [node.$ref]);
    }

    const fragment = parseResult.value.fragment;

    if (!fragmentIsPointer(fragment)) {
      return fail('E_UNSUPPORTED_FRAGMENT', [node.$ref]);
    }

    const ref = stringifyReference(parseResult.value);

    const lookupResult = get(root, fragment);

    if (!lookupResult.ok) {
      return lookupResult;
    }

    if (!usedReferences.includes(ref)) {
      const referencedNode = lookupResult.value;

      usedReferences.push(ref);

      const result = await _collectUsedReferences(
        options,
        root,
        referencedNode,
        usedReferences,
      );

      if (!result.ok) {
        return result;
      }

      usedReferences = result.value;
    }
  }

  for (const key of keys) {
    if (key === '$ref') {
      continue;
    }
    const result = await _collectUsedReferences(
      options,
      root,
      node[key],
      usedReferences,
    );

    if (!result.ok) {
      return result;
    }

    usedReferences = result.value;
  }
  return ok(usedReferences);
}
