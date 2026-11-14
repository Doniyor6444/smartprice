import { HttpStatus } from '@nestjs/common';
import { z } from 'zod';
import { AppError } from './errors';

/** Validates untrusted input and throws a 400 with field-level details on failure. */
export function parseInput<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value ?? {});
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    throw new AppError('VALIDATION_ERROR', HttpStatus.BAD_REQUEST, details);
  }
  return result.data;
}

/** OpenAPI-compatible JSON schema for a Zod schema (used for Swagger and AI tool definitions). */
export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}
