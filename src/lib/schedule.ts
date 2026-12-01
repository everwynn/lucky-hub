/**
 * 开奖日程：双色球每周二、四、日 21:15（北京时间）开奖。
 *
 * 全部计算用「真实 UTC 时间戳」，只是取日期分量时平移到北京时间再读，
 * 这样不依赖运行环境的时区设置——GitHub Actions 跑在 UTC、
 * 本地跑在东八区，结果必须一致。
 *
 * 纯函数，时间由调用方传入，测试可以直接构造任意时刻。
 */

/** 开奖日（getUTCDay：0=周日） */
const DRAW_WEEKDAYS = new Set([0, 2, 4]);
/** 北京 21:15 = UTC 13:15 */
const DRAW_UTC_HOUR = 13;
const DRAW_UTC_MINUTE = 15;
const BJ_OFFSET_MS = 8 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
const WEEK_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

const pad = (n: number) => String(n).padStart(2, '0');

interface BjParts {
  year: number;
  month: number;
  date: number;
  weekday: number;
}

/** 真实时间戳 → 北京时间的日期分量（借 UTC 接口读取，不受本机时区影响） */
function bjParts(ms: number): BjParts {
  const d = new Date(ms + BJ_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    date: d.getUTCDate(),
    weekday: d.getUTCDay(),
  };
}

/**
 * 下一次开奖时刻（真实 UTC 时间戳）。
 * 严格取「未来」：正好 21:15:00 时返回下个开奖日，
 * 因为这一刻开的是本期，数据还没出来。
 */
export function nextDrawAt(nowMs: number): number {
  const now = bjParts(nowMs);
  // 从今天开始逐天找，最多 3 天必有开奖日；8 天是安全上限
  for (let i = 0; i < 8; i++) {
    const day = new Date(Date.UTC(now.year, now.month, now.date + i));
    if (!DRAW_WEEKDAYS.has(day.getUTCDay())) continue;
    const at = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), DRAW_UTC_HOUR, DRAW_UTC_MINUTE);
    if (at > nowMs) return at;
  }
  // 走不到这里，纯防御：返回一周后同一时刻
  return nowMs + 7 * DAY_MS;
}

export interface Countdown {
  /** 开奖日期，如「今天」「周四 12-03」 */
  when: string;
  /** 距离开奖还有多久，如「1 天 3 小时」 */
  left: string;
  /** 距离开奖的毫秒数 */
  diffMs: number;
}

export function countdown(nowMs: number): Countdown {
  const at = nextDrawAt(nowMs);
  const diffMs = at - nowMs;
  const target = bjParts(at);
  const today = bjParts(nowMs);

  const sameDay =
    target.year === today.year && target.month === today.month && target.date === today.date;
  const when = sameDay
    ? '今天'
    : `${WEEK_LABELS[target.weekday]} ${pad(target.month + 1)}-${pad(target.date)}`;

  const hours = Math.floor(diffMs / 3_600_000);
  const mins = Math.floor((diffMs % 3_600_000) / 60_000);
  let left: string;
  if (hours >= 24) left = `${Math.floor(hours / 24)} 天 ${hours % 24} 小时`;
  else if (hours >= 1) left = `${hours} 小时 ${mins} 分`;
  else left = `${Math.max(mins, 1)} 分钟`;

  return { when, left, diffMs };
}
