export type JsonSchemaURI = string;
export type JsonSchemaFragment = string;
export type JsonSchemaReference =
  `${JsonSchemaURI}#${JsonSchemaFragment}` | JsonSchemaURI;
export interface ParsedJsonSchemaReference {
  uri: JsonSchemaURI;
  fragment: JsonSchemaFragment;
}
