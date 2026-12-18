/**
 * Reading the external API's OpenAPI spec (GET /api/v1/openapi.json) in the studio and on
 * /docs/api, so both always show the endpoints the server really has.
 */

type Schema = { type?: string; description?: string; enum?: unknown[]; properties?: Record<string, Schema>; required?: string[]; items?: Schema };

export type Parameter = { name: string; in: "path" | "query"; required: boolean; description?: string; schema?: Schema };

type Operation = {
  tags: string[];
  summary: string;
  description?: string;
  "x-access": "read" | "write";
  parameters: Parameter[];
  requestBody?: { content: { "application/json": { schema: Schema } } };
  responses: { "200": { description: string } };
};

export type OpenapiSpec = {
  info: { title: string; description: string };
  servers: { url: string }[];
  tags: { name: string }[];
  paths: Record<string, Record<string, Operation>>;
};

export type ApiOperation = {
  method: string;
  path: string;
  tag: string;
  summary: string;
  description?: string;
  access: "read" | "write";
  parameters: Parameter[];
  body?: Schema;
  returns: string;
};

/** Every operation in the order the spec lists them, which is the order of the docs. */
export function list_operations(spec: OpenapiSpec): ApiOperation[] {
  return Object.entries(spec.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({
      method: method.toUpperCase(),
      path,
      tag: operation.tags[0],
      summary: operation.summary,
      description: operation.description,
      access: operation["x-access"],
      parameters: operation.parameters,
      body: operation.requestBody?.content["application/json"].schema,
      returns: operation.responses["200"].description,
    })),
  );
}

/** Operations grouped under their tag, keeping the spec's order of tags. */
export function group_by_tag(spec: OpenapiSpec) {
  const operations = list_operations(spec);
  return spec.tags.map((tag) => ({ tag: tag.name, operations: operations.filter((operation) => operation.tag === tag.name) }));
}

/** A stable anchor for an operation on /docs/api, e.g. "get-publications-id". */
export function operation_anchor(operation: Pick<ApiOperation, "method" | "path">) {
  return `${operation.method}-${operation.path}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
