export const TDS_VERSION = Object.freeze({
  '7_1': 0x71_00_00_01,
  '7_2': 0x72_09_00_02,
  '7_3_A': 0x73_0a_00_03,
  '7_3_B': 0x73_0b_00_03,
  '7_4': 0x74_00_00_04,
  '8_0': 0x08_00_00_00,
});

export const TEDIOUS_ISOLATION_LEVEL = Object.freeze({
  NO_CHANGE: 0x00,
  READ_UNCOMMITTED: 0x01,
  READ_COMMITTED: 0x02,
  REPEATABLE_READ: 0x03,
  SERIALIZABLE: 0x04,
  SNAPSHOT: 0x05,
});
