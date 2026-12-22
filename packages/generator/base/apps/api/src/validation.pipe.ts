import { type ArgumentMetadata, Injectable, StandardSchemaValidationPipe } from "@nestjs/common";
import { z } from "zod";

import { readQuery } from "#src/query-input";

/**
 * A body that names a field its schema does not have is refused: dropped without a word, a
 * mistyped field was lost behind a 201. A route that takes more than it reads, such as the
 * webhook of another service, writes its body with `z.looseObject`.
 */
@Injectable()
export class ValidationPipe extends StandardSchemaValidationPipe {
  override transform<T>(value: T, metadata: ArgumentMetadata): Promise<T> {
    const { type, schema } = metadata;
    if (type === "body" && schema instanceof z.ZodObject && !schema.def.catchall) {
      return super.transform<T>(value, { ...metadata, schema: schema.strict() });
    }
    if (type === "query" && schema instanceof z.ZodObject) {
      return super.transform<T>(readQuery(schema.shape, value) as T, metadata);
    }
    return super.transform<T>(value, metadata);
  }
}
