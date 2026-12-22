import { type JsonPointer } from 'ya-json-pointer';
import { type JsonSchemaFragment } from './types.js';

export function fragmentIsPointer(
  fragment: JsonSchemaFragment,
): fragment is JsonPointer {
  return fragment === '' || fragment.startsWith('/');
}
