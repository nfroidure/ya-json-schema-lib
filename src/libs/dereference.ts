import { type JsonObject, type JsonValue } from 'type-fest';
import { parseReference, stringifyReference } from './reference.js';
import { get } from 'ya-json-pointer';
import { fragmentIsPointer } from './fragment.js';
import { fail, ok, type Result } from 'zresult';
import { YError } from 'yerror';
import fastURI from 'fast-uri';
import { JSONSchema } from 'ya-json-schema-types';

export interface JsonSchemaDereferenceErrorRegistry {
  /** Thrown when a circular ref exists */
  E_CIRCULAR_REF: [ref: string, visited: string[]];
}

declare module 'yerror' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface YErrorRegistry extends JsonSchemaDereferenceErrorRegistry {}
}

// Required since Fast URI is still CommonJS...
// See https://github.com/fastify/fast-uri/issues/246
const { equal } = fastURI;

/** Dereference all $ref */
export async function dereference(
  options: {
    baseURI: string;
    circular: 'error' | 'ignore' | JSONSchema;
  } = { circular: 'ignore', baseURI: 'urn:unknown' },
  root: JsonValue,
  node: JsonValue = root,
  parentsReferences: string[] = [],
): Promise<
  Result<
    JsonValue,
    | YError<'E_BAD_REF_URI'>
    | YError<'E_UNSUPPORTED_FRAGMENT'>
    | YError<'E_UNSUPPORTED_EXTERNAL_REF'>
    | YError<'E_JSON_POINTER_BAD_TOKEN'>
    | YError<'E_JSON_POINTER_INVALID'>
    | YError<'E_CIRCULAR_REF'>
    | YError<'E_JSON_POINTER_QUERY_FAILURE'>
  >
> {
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
      const result = await dereference(options, root, item, parentsReferences);

      if (!result.ok) {
        return result;
      }

      newNode.push(result.value);
    }
    return ok(newNode);
  }

  if (typeof node === 'object') {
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

      if (parentsReferences.includes(ref)) {
        if (options.circular === 'error') {
          return fail('E_CIRCULAR_REF', [ref, parentsReferences]);
        } else if (options.circular === 'ignore') {
          preserveCircularReference = true;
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

        const result = await dereference(options, root, referencedObject, [
          ...parentsReferences,
          ref,
        ]);

        if (!result.ok) {
          return result;
        }

        dereferencedNode = result.value;
      }
    }

    // This is not supposed to happen
    if (
      typeof dereferencedNode === 'undefined' &&
      nodeHasRef &&
      !preserveCircularReference
    ) {
      throw new YError('E_UNEXPECTED_ERROR');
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

      const result = await dereference(
        options,
        root,
        node[key] ?? null,
        parentsReferences,
      );

      if (!result.ok) {
        return result;
      }
      newNode[key] = result.value;
    }
    return ok(newNode);
  }

  // This is not supposed to happen
  throw new YError('E_UNEXPECTED_ERROR');
}
