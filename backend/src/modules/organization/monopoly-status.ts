import { HttpStatus } from '@nestjs/common';
import type { MonopolyStatus } from '../../common/auth/roles';
import { AppError } from '../../common/errors';

export type MonopolyDecision = 'confirm' | 'reject';

/**
 * An administrator may confirm or reject from any status, so a mistaken decision can be undone.
 * A decision that changes nothing is refused, so the review record always marks a real change.
 */
export function nextMonopolyStatus(current: MonopolyStatus, decision: MonopolyDecision): MonopolyStatus {
  const next: MonopolyStatus = decision === 'confirm' ? 'confirmed' : 'rejected';
  if (next === current) throw new AppError('MONOPOLY_STATUS_UNCHANGED', HttpStatus.CONFLICT);
  return next;
}
