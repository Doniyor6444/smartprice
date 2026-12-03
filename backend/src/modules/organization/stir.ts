import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../common/errors';

/** Returns the taxpayer number as nine digits, tolerating the spaces and dashes people type. */
export function normalizeStir(input: string): string {
  const digits = input.replace(/[\s-]/g, '');
  if (!/^\d{9}$/.test(digits)) throw new AppError('STIR_INVALID', HttpStatus.BAD_REQUEST);
  return digits;
}
