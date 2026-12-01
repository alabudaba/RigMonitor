const { z } = require('zod');
const text = z
  .string()
  .max(160)
  .regex(/^[^\p{C}]*$/u);
const count = z.number().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable();
const pct = z.number().min(0).max(100).nullable();
const temp = z.number().min(-80).max(250).nullable();
const object = z.strictObject;
const inventory = object({
  formFactor: z.enum(["desktop", "laptop", "all-in-one", "unknown"]).optional(),
  cpu: z.array(text).max(16),
  graphics: z.array(text).max(32),
  board: text.nullable(),
  bios: text.nullable(),
  os: text.nullable(),
  memorySpeedMTs: z.array(count).max(64),
  disks: z.array(text).max(64),
});
const sample = object({
  version: z.literal(1),
  type: z.literal('sample'),
  ts: z.number().int().positive(),
  cpu: pct,
  cores: z.array(pct).max(1024),
  cpuMHz: count,
  cpuC: temp,
  cpuW: count,
  load: pct,
  used: count,
  total: count,
  gpus: z
    .array(
      object({
        name: text,
        load: pct,
        tempC: temp,
        clockMHz: count,
        powerW: count,
        vramMiB: count,
        vramTotalMiB: count,
        hotspotC: temp.optional(),
        memoryClockMHz: z.number().min(0).max(100000).nullable().optional(),
        voltageV: z.number().min(0).max(10).nullable().optional(),
        fanPct: pct.optional(),
        fanSensors: z.array(object({ name: text, rpm: z.number().min(0).max(100000) })).max(8).optional(),
      }),
    )
    .max(32),
  volumes: z.array(object({ letter: z.string().regex(/^[A-Z]:$/), size: count, free: count })).max(26),
  readBps: count,
  writeBps: count,
  rxBps: count,
  txBps: count,
  uptimeS: count,
  drives: z
    .array(
      object({
        index: count,
        health: z.enum(['Healthy', 'Warning', 'Unhealthy', 'Unknown']).nullable(),
        tempC: temp,
      }),
    )
    .max(64),
  fansRpm: z.array(count).max(64),
}).refine(
  (s) =>
    (s.used === null || s.total === null || s.used <= s.total) &&
    s.volumes.every((v) => v.free === null || v.size === null || v.free <= v.size),
);
module.exports = { inventory, sample };
