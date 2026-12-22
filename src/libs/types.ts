export type JsonSchemaURI = string;
export type JsonSchemaFragment = string;
export type JsonSchemaReference =
  `${JsonSchemaURI}#${JsonSchemaFragment}` | JsonSchemaURI;
export interface ParsedJsonSchemaReference {
  uri: JsonSchemaURI;
  fragment: JsonSchemaFragment;
}

declare module 'yerror' {
  interface YErrorRegistry {
    /** Thrown when a ref is made of a bad URI */
    E_BAD_REF_URI: [ref: string];

    /** Thrown when a ref is external URI */
    E_UNSUPPORTED_EXTERNAL_REF: [ref: string];

    /** Thrown when a ref has non JSON pointer fragment */
    E_UNSUPPORTED_FRAGMENT: [ref: string];

    /** Thrown when a circular ref exists */
    E_CIRCULAR_REF: [ref: string, visited: string[]];
  }
}
