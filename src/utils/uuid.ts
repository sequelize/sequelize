import { randomBytes, randomFillSync } from 'crypto';

const UUID_BYTES = 16;
const TICKS_PER_MS = 10000;
const GREGORIAN_OFFSET_MS = 12219292800000;

const pool = Buffer.alloc(UUID_BYTES * 64);
let poolOffset = pool.length;

let node: Buffer | undefined;
let clockSequence = 0;
let lastMs = 0;
let ticks = 0;

function format(bytes: Buffer): string {
  const hex = bytes.toString('hex');

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Creates a random UUID (version 4).
 * Replaces `crypto.randomUUID`, which does not exist in Node.js 10.
 */
export function uuidv4(): string {
  if (poolOffset === pool.length) {
    randomFillSync(pool);
    poolOffset = 0;
  }

  const bytes = pool.slice(poolOffset, poolOffset + UUID_BYTES);
  poolOffset += UUID_BYTES;

  bytes[6] = bytes[6] & 0x0f | 0x40;
  bytes[8] = bytes[8] & 0x3f | 0x80;

  return format(bytes);
}

/**
 * Creates a time-based UUID (version 1) with a random node id instead of a MAC address.
 *
 * @param now The time to use, in milliseconds since the Unix epoch
 */
export function uuidv1(now: number = Date.now()): string {
  if (!node) {
    node = randomBytes(6);
    node[0] |= 0x01;
    clockSequence = randomBytes(2).readUInt16BE(0) & 0x3fff;
  }

  if (now > lastMs) {
    ticks = 0;
  } else if (now < lastMs || ++ticks === TICKS_PER_MS) {
    clockSequence = clockSequence + 1 & 0x3fff;
    ticks = 0;
  }

  lastMs = now;

  const ms = now + GREGORIAN_OFFSET_MS;
  const low = ms % 0x100000000 * TICKS_PER_MS + ticks;
  const high = Math.floor(ms / 0x100000000) * TICKS_PER_MS + Math.floor(low / 0x100000000);

  const bytes = Buffer.alloc(UUID_BYTES);
  bytes.writeUInt32BE(low % 0x100000000, 0);
  bytes.writeUInt16BE(high & 0xffff, 4);
  bytes.writeUInt16BE(high >>> 16 & 0x0fff | 0x1000, 6);
  bytes.writeUInt16BE(clockSequence | 0x8000, 8);
  node.copy(bytes, 10);

  return format(bytes);
}
