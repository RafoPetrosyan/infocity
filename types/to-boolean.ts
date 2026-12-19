import { Transform } from 'class-transformer';

/**
 * Parses a boolean query parameter. `@Type(() => Boolean)` turns every
 * non-empty string, "false" included, into `true`, so the raw value is read.
 */
export function ToBoolean() {
  return Transform(({ obj, key }) => {
    const raw = obj[key];
    if (raw === true || raw === 'true' || raw === '1') return true;
    if (raw === false || raw === 'false' || raw === '0') return false;
    return raw;
  });
}
