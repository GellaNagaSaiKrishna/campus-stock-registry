import { isValidDateKey } from './superapp-calendar';

export const MAX_MYSQL_INT = 4_294_967_295;

/**
 * Checks whether the input is a valid non-null plain JSON object (not an array, not a primitive).
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates integer fits within MySQL INT UNSIGNED range [min, max].
 */
export function isValidUnsignedInt(value: unknown, min = 0, max = MAX_MYSQL_INT): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export { isValidDateKey };

