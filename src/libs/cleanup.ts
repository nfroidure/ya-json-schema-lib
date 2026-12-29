import { type JsonValue } from 'type-fest';
import { collectUsedReferences, stringifyReference } from './reference.js';
import { fail, ok, type Result, unwrap } from 'zresult';
import { YError } from 'yerror';
import {
  get,
  type JsonPointer,
  parse,
  remove,
  stringify,
} from 'ya-json-pointer';

/**
 * Remove all unused definitions for the given node
 */
export async function cleanup(
  options: {
    baseURI: string;
  } = { baseURI: 'urn:unknown' },
  definitionsPointers: JsonPointer[] = ['/$defs', '/definitions'],
  root: JsonValue,
  node: JsonValue = root,
): Promise<
  Result<
    JsonValue,
    | YError<'E_BAD_REF_URI'>
    | YError<'E_UNSUPPORTED_FRAGMENT'>
    | YError<'E_UNSUPPORTED_EXTERNAL_REF'>
    | YError<'E_JSON_POINTER_BAD_TOKEN'>
    | YError<'E_JSON_POINTER_INVALID'>
    | YError<'E_JSON_POINTER_QUERY_FAILURE'>
    | YError<'E_BAD_JSON_VALUE'>
  >
> {
  if (
    typeof root === 'undefined' ||
    typeof root === 'function' ||
    typeof root === 'symbol' ||
    typeof root === 'bigint'
  ) {
    return fail('E_BAD_JSON_VALUE', [root]);
  }

  root = JSON.parse(JSON.stringify(root));

  const result = await collectUsedReferences(options, root, node);

  if (!result.ok) {
    return result;
  }

  const usedReferences = result.value;

  for (const definitionsPointer of definitionsPointers) {
    const lookupResult = get(root, definitionsPointer);

    if (!lookupResult.ok) {
      continue;
    }

    const value = lookupResult.value;

    if (value == null || typeof value !== 'object' || value instanceof Array) {
      continue;
    }

    const keys = Object.getOwnPropertyNames(value);

    for (const key of keys) {
      const definitionPath = [...unwrap(parse(definitionsPointer)), key];
      const definitionFragment = stringify(definitionPath);

      const ref = stringifyReference({
        uri: options.baseURI,
        fragment: definitionFragment,
      });

      if (usedReferences.includes(ref)) {
        continue;
      }

      const result = remove(root, definitionFragment);

      if (!result.ok) {
        return result;
      }
    }
  }

  return ok(root);
}
