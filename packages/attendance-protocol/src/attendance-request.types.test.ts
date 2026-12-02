import { describe, expect, it } from 'vitest';

import {
  ATTENDANCE_REQUEST_REASONS,
  type AttendanceRequestReason,
} from './attendance-request.types.js';

describe('ATTENDANCE_REQUEST_REASONS (backend AttendanceRequestReason)', () => {
  it('names every reason once, OTHER last', () => {
    const every: Record<AttendanceRequestReason, true> = {
      NO_INTERNET: true,
      PHONE_NOT_WORKING: true,
      FORGOT: true,
      OTHER: true,
    };
    expect([...ATTENDANCE_REQUEST_REASONS]).toEqual(Object.keys(every));
  });
});
