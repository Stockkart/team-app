import { describe, expect, it } from 'vitest';

import { NOTICE_MAX_BODY, NOTICE_MAX_TITLE } from './notice.types.js';

describe('notice limits (backend NoticeService)', () => {
  it('match the server: a title of 80 characters, a text of 1,000', () => {
    expect(NOTICE_MAX_TITLE).toBe(80);
    expect(NOTICE_MAX_BODY).toBe(1000);
  });
});
