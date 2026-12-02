import { nextMonopolyStatus } from './monopoly-status';

describe('nextMonopolyStatus', () => {
  it('confirms from any other status', () => {
    expect(nextMonopolyStatus('pending', 'confirm')).toBe('confirmed');
    expect(nextMonopolyStatus('none', 'confirm')).toBe('confirmed');
    expect(nextMonopolyStatus('rejected', 'confirm')).toBe('confirmed');
  });

  it('rejects from any other status, so a mistaken confirmation can be undone', () => {
    expect(nextMonopolyStatus('pending', 'reject')).toBe('rejected');
    expect(nextMonopolyStatus('confirmed', 'reject')).toBe('rejected');
    expect(nextMonopolyStatus('none', 'reject')).toBe('rejected');
  });

  it('refuses a decision that changes nothing', () => {
    const unchanged = expect.objectContaining({ code: 'MONOPOLY_STATUS_UNCHANGED', status: 409 });
    expect(() => nextMonopolyStatus('confirmed', 'confirm')).toThrow(unchanged);
    expect(() => nextMonopolyStatus('rejected', 'reject')).toThrow(unchanged);
  });
});
