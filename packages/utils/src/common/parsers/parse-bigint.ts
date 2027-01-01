import { buildNullBasedParser } from '../_internal/build-parser.js';
import { inspect } from '../inspect.js';
import { isNumber } from '../predicates/is-number.js';

/**
 * The base 10 regex is special because it accepts the scientific notation
 */
const BASE10_INTEGER_REGEX =
  /^(?<integerStr>-?[0-9]*)(\.(?<decimalStr>[0-9]+))?([eE](?<exponentStr>[-+]?[0-9]+))?$/;

/**
 * The largest exponent a JS number can have. Without a limit, a short string
 * such as '1e10000000' would expand to millions of digits and block the event loop.
 */
const MAX_EXPONENT = 308;

function parseBigIntInternal(value: string | number): bigint | null {
  if (isNumber(value)) {
    if (!Number.isSafeInteger(value)) {
      return null;
    }

    return BigInt(value);
  }

  if (value === '') {
    return null;
  }

  const match = BASE10_INTEGER_REGEX.exec(value);
  if (!match) {
    return null;
  }

  const { integerStr, decimalStr = '', exponentStr = '0' } = match.groups!;
  let digits = integerStr.replace('-', '') + decimalStr;
  if (digits.length === 0) {
    return null;
  }

  digits = digits.replace(/^0+/, '');
  if (digits.length === 0) {
    return 0n;
  }

  const scale = Number(exponentStr) - decimalStr.length;
  if (scale > MAX_EXPONENT) {
    return null;
  }

  try {
    if (scale < 0) {
      // Shifting left must only discard zeros to preserve the exact integer value.
      if (-scale >= digits.length || !/^0+$/.test(digits.slice(scale))) {
        return null;
      }

      digits = digits.slice(0, scale);
    } else {
      digits += '0'.repeat(scale);
    }

    return BigInt((integerStr.startsWith('-') ? '-' : '') + digits);
  } catch {
    return null;
  }
}

/**
 * Parses a string as a bigint in base 10.
 *
 * Unlike {@link parseSafeInteger}, this function does not support specifying the radix; it is always base 10.
 * This method supports the scientific notation (e.g. 5e1 produces 50n).
 * The Scientific notation is only allowed in base 10.
 *
 * @param value The string to parse as a safe integer
 * @returns The corresponding bigint value
 */
export const parseBigInt = buildNullBasedParser(
  parseBigIntInternal,
  value => `Cannot convert ${inspect(value)} to a BigInt.`,
);
