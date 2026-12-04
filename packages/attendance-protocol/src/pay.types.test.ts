import { describe, expect, it } from 'vitest';

import { PAY_QUERIES_PER_DAY, PAY_QUERY_MAX_NOTE } from './pay.types.js';

describe('pay query limits (backend WorkerPayService)', () => {
  it('match the server: a note of 300 characters, 5 a day', () => {
    expect(PAY_QUERY_MAX_NOTE).toBe(300);
    expect(PAY_QUERIES_PER_DAY).toBe(5);
  });
});
