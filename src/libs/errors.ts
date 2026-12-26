import { type JsonSchemaDereferenceErrorRegistry } from './dereference.js';
import { type JsonSchemaReferenceErrorRegistry } from './reference.js';

export type JsonSchemaErrorRegistry = JsonSchemaReferenceErrorRegistry &
  JsonSchemaDereferenceErrorRegistry;
