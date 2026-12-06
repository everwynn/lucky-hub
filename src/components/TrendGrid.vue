<script setup lang="ts">
/**
 * 最近 N 期点阵走势图（30 / 100，由父组件决定）。
 * 不把相邻期连成折线：折线会暗示期与期之间存在连续性，与独立随机的事实相反。
 * 每个格子都画 1px 网格线：这一页的用法就是横向找号、纵向看期，没有网格线很容易读到相邻行。
 * 悬停时整行、整列同时高亮，帮助把视线锁在一条横带和一条竖带上。
 * 触屏没有悬停：放大弹窗里点一下格子固定高亮，再点同一格取消；
 * 卡片态保留「点哪都能放大」，两种点击不混淆。
 * 期号列 sticky 在左侧，横向滚动时保持可见；表头 sticky 在顶部，100 期时纵向滚动不丢列号。
 * 卡片只有 736px 宽，51 列必然放不下；expanded 模式改用 table-fixed 均分列宽铺满弹窗，
 * 让“想看某一期的蓝号得先左右滑”这件事不再发生。
 */
import { computed, ref } from 'vue';
import type { Draw } from '../lib/types';

const props = withDefaults(defineProps<{ draws: Draw[]; expanded?: boolean }>(), {
  expanded: false,
});
const emit = defineEmits<{ (e: 'zoom'): void }>();

/** 最新在前；用 computed 保证父组件数据变化时同步 */
const rows = computed(() => [...props.draws].reverse());
const pad = (n: number) => String(n).padStart(2, '0');
const RED = Array.from({ length: 33 }, (_, i) => i + 1);
const BLUE = Array.from({ length: 16 }, (_, i) => i + 1);

const hoverRow = ref(-1); // -1 表示无悬停
const hoverCol = ref(-1);
/** 点击固定高亮：触屏没有 hover，固定后才能看清整行整列 */
const pinned = ref(false);

/** 事件委托：1500+ 单元格只绑一个监听器，靠 cellIndex / rowIndex 定位 */
function onTableOver(e: MouseEvent) {
  // 已点击固定时，鼠标滑动不再改高亮
  if (pinned.value) return;
  const pos = cellPos(e);
  if (!pos) return;
  if (pos.row === hoverRow.value && pos.col === hoverCol.value) return;
  hoverRow.value = pos.row;
  hoverCol.value = pos.col;
}

function clearHover() {
  if (pinned.value) return;
  hoverRow.value = -1;
  hoverCol.value = -1;
}

/** 从事件定位到行列；表头行返回 row = -1（只高亮列） */
function cellPos(e: MouseEvent): { row: number; col: number } | null {
  const cell = (e.target as HTMLElement).closest<HTMLTableCellElement>('td,th');
  if (!cell) return null;
  const tr = cell.parentElement as HTMLTableRowElement;
  const row = tr.parentElement?.tagName === 'TBODY' ? tr.rowIndex - 1 : -1;
  return { row, col: cell.cellIndex };
}

/** sticky 期号列必须保持不透明，所以自己决定底色；hover 用 line 色，亮暗两向都有足够对比 */
const stickyBg = (i: number) =>
  hoverCol.value === 0 || hoverRow.value === i ? 'bg-line' : 'bg-panel';

const colBg = (col: number) => (hoverCol.value === col ? 'bg-line' : '');

/** 表头要 sticky 在滚动区顶部，必须有实底，否则纵向滚动时下面的点会透出来。
 *  卡片态同样 sticky：100 期时限高滚动，列号一滚走就不知道每列对应几号了 */
const headBg = (col: number) => (hoverCol.value === col ? 'bg-line' : 'bg-panel');

/** 行高随视口高度伸缩：桌面舒展到 26px，手机横屏压到 16px，少滚一点 */
const cellH = computed(() => (props.expanded ? 'h-[clamp(16px,2.6vh,26px)]' : 'h-4'));
const dotSize = computed(() => (props.expanded ? 'h-2 w-2' : 'h-1.5 w-1.5'));

/** 卡片态点哪都是放大；放大态里点击切换固定高亮，再点同一格取消 */
function onTableClick(e: MouseEvent) {
  if (!props.expanded) {
    emit('zoom');
    return;
  }
  const pos = cellPos(e);
  if (!pos) return;
  const same = pinned.value && pos.row === hoverRow.value && pos.col === hoverCol.value;
  if (same) {
    pinned.value = false;
    hoverRow.value = -1;
    hoverCol.value = -1;
    return;
  }
  pinned.value = true;
  hoverRow.value = pos.row;
  hoverCol.value = pos.col;
}
</script>

<template>
  <figure :class="expanded ? '' : 'panel'">
    <figcaption v-if="!expanded" class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h2 class="text-sm font-semibold">最近 {{ rows.length }} 期走势</h2>
        <p class="mt-1 text-xs leading-5 text-muted">
          每一期都是独立事件，观察这些点的位置无法推出下一期会落在哪里。
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <!-- 期数切换由父组件提供，组件本身不关心 30 还是 100 -->
        <slot name="actions" />
        <button
          type="button"
          class="btn-secondary min-h-9 shrink-0 px-2.5 text-xs"
          :aria-label="`放大查看最近 ${rows.length} 期走势`"
          @click="emit('zoom')"
        >
          放大
        </button>
      </div>
    </figcaption>

    <!-- 放大态不自己建滚动容器：overflow-x 会把 overflow-y 一并变成 auto，
         sticky 表头就会盯住这个不滚动的小容器而不是弹窗的滚动区，列号依然会滚走 -->
    <div
      :class="[
        expanded ? '' : 'mt-3 overflow-x-auto cursor-zoom-in',
        // 100 期时限高，卡片高度与 30 期时相当，切换和放大按钮不会滚出视野；
        // 34rem 略高于 30 期的实际高度，所以 30 期时不会出现纵向滚动条
        !expanded && rows.length > 30 ? 'max-h-[34rem] overflow-y-auto overscroll-contain' : '',
      ]"
    >
      <table
        class="border-separate border-spacing-0 border-t border-l border-line text-[10px]"
        :class="expanded ? 'w-full min-w-[640px] table-fixed' : ''"
        role="img"
        :aria-label="`最近 ${rows.length} 期号码走势图，详细号码见首页表格`"
        @mouseover="onTableOver"
        @mouseleave="clearHover"
        @touchstart.passive="clearHover"
        @click="onTableClick"
      >
        <thead>
          <tr class="text-muted">
            <th
              scope="col"
              class="sticky left-0 top-0 z-30 border-r border-b border-line px-1 text-left font-normal"
              :class="[hoverCol === 0 ? 'bg-line' : 'bg-panel', expanded ? 'w-10' : '']"
            >期</th>
            <th
              v-for="(n, j) in RED"
              :key="n"
              scope="col"
              class="sticky top-0 z-20 whitespace-nowrap border-r border-b border-line font-normal"
              :class="[headBg(j + 1), expanded ? '' : 'w-3']"
            >{{ pad(n) }}</th>
            <th
              scope="col"
              class="sticky top-0 z-20 border-r border-b border-line"
              :class="[hoverCol === 34 ? 'bg-line' : 'bg-panel', expanded ? 'w-2' : 'w-1']"
            ></th>
            <th
              v-for="(n, j) in BLUE"
              :key="`b-${n}`"
              scope="col"
              class="sticky top-0 z-20 whitespace-nowrap border-r border-b border-line font-normal text-lucky-blue"
              :class="[headBg(35 + j), expanded ? '' : 'w-3']"
            >
              {{ pad(n) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(d, i) in rows" :key="d.code" :class="hoverRow === i ? 'bg-line' : ''">
            <th
              scope="row"
              class="sticky left-0 z-10 border-r border-b border-line px-1 text-left font-normal tabular-nums text-muted"
              :class="[stickyBg(i), expanded ? 'w-10' : '']"
              :title="d.code"
            >{{ d.code.slice(-3) }}</th>
            <td
              v-for="(n, j) in RED"
              :key="n"
              class="border-r border-b border-line text-center"
              :class="[colBg(j + 1), cellH]"
            >
              <span
                v-if="d.red.includes(n)"
                class="inline-block rounded-full bg-lucky-red"
                :class="dotSize"
              ></span>
            </td>
            <td
              class="border-r border-b border-line"
              :class="[hoverCol === 34 ? 'bg-line' : 'bg-line/30', expanded ? 'w-2' : '']"
            ></td>
            <td
              v-for="(n, j) in BLUE"
              :key="`b-${n}`"
              class="border-r border-b border-line text-center"
              :class="[colBg(35 + j), cellH]"
            >
              <span
                v-if="d.blue === n"
                class="inline-block rounded-full bg-lucky-blue"
                :class="dotSize"
              ></span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </figure>
</template>
