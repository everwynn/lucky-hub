import test from 'node:test';
import assert from 'node:assert/strict';
import { nextDrawAt, countdown } from '../../src/lib/schedule.ts';

/**
 * 开奖时刻固定：周二、四、日 21:15 北京时间 = 13:15 UTC。
 * 用例全部用带时区的 ISO 字符串构造，不依赖本机时区。
 */
const at = (iso: string) => Date.parse(iso);
const iso = (ms: number) => new Date(ms).toISOString();

test('周二当天未到 21:15，返回当天开奖时刻', () => {
  assert.equal(iso(nextDrawAt(at('2026-12-01T20:00:00+08:00'))), '2026-12-01T13:15:00.000Z');
});

test('周二已过 21:15，返回周四', () => {
  assert.equal(iso(nextDrawAt(at('2026-12-01T21:20:00+08:00'))), '2026-12-03T13:15:00.000Z');
});

test('正好 21:15 整点视为已开奖，顺延到下个开奖日', () => {
  assert.equal(iso(nextDrawAt(at('2026-12-01T21:15:00+08:00'))), '2026-12-03T13:15:00.000Z');
});

test('周四当天返回当天，周五顺延到周日', () => {
  assert.equal(iso(nextDrawAt(at('2026-12-03T10:00:00+08:00'))), '2026-12-03T13:15:00.000Z');
  assert.equal(iso(nextDrawAt(at('2026-12-04T10:00:00+08:00'))), '2026-12-06T13:15:00.000Z');
});

test('周日深夜顺延到下周二，跨周正确', () => {
  assert.equal(iso(nextDrawAt(at('2026-12-06T23:00:00+08:00'))), '2026-12-08T13:15:00.000Z');
});

test('跨月边界：11-30 周一，下个开奖日是 12-01 周二', () => {
  assert.equal(iso(nextDrawAt(at('2026-11-30T12:00:00+08:00'))), '2026-12-01T13:15:00.000Z');
});

test('跨年边界：12-31 周四已过，顺延到次年 1-3 周日', () => {
  assert.equal(iso(nextDrawAt(at('2026-12-31T22:00:00+08:00'))), '2027-01-03T13:15:00.000Z');
});

test('countdown 当天开奖显示「今天」', () => {
  const c = countdown(at('2026-12-01T20:00:00+08:00'));
  assert.equal(c.when, '今天');
  assert.equal(c.left, '1 小时 15 分');
  assert.equal(c.diffMs, 75 * 60 * 1000);
});

test('countdown 非当天显示星期和日期', () => {
  const c = countdown(at('2026-12-01T22:00:00+08:00'));
  assert.equal(c.when, '周四 12-03');
  assert.equal(c.left, '1 天 23 小时');
});

test('countdown 不足一天按小时分钟、不足一小时按分钟', () => {
  assert.equal(countdown(at('2026-12-03T19:00:00+08:00')).left, '2 小时 15 分');
  assert.equal(countdown(at('2026-12-03T21:10:00+08:00')).left, '5 分钟');
});
