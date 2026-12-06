<script setup lang="ts">
/**
 * 走势图放大弹窗。
 * 卡片只有 736px 宽，51 列放不下，必然出现横向滚动；放大后按视口宽度把列宽均分，一屏能看全。
 * 竖屏手机的屏幕宽度注定了 51 列塞不进去，所以靠 zoom-rotate（见 global.css）
 * 直接按横屏尺寸排版再转 90°：用户把手机横过来，画面正好转正。
 * 这条路不依赖任何浏览器 API，iOS 和国产内核同样生效。
 * 是否触屏用 maxTouchPoints 判断，不用 pointer: coarse——部分安卓 WebView、
 * 微信内置浏览器会把它报成 fine，媒体查询一旦不匹配，自动横屏就完全不会发生。
 * 能自动横屏的设备（Android Chrome）额外请求全屏 + 锁方向，成功时屏幕真的转过去，
 * 媒体查询随之失效，旋转自动让位。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { Draw } from '../lib/types';
import TrendGrid from './TrendGrid.vue';

defineProps<{ draws: Draw[] }>();
const emit = defineEmits<{ (e: 'close'): void }>();

/** 弹窗面板本身：全屏请求要落在它身上，指整个文档在部分内核会被直接拒绝 */
const panel = ref<HTMLElement | null>(null);
const isFullscreen = ref(false);
/** 触屏判定：最大触摸点数 > 0，或暴露了 touch 事件接口 */
const isTouch = ref(false);
/** 设备当前是不是竖屏，由 matchMedia 监听；转屏时自动更新 */
const portrait = ref(false);
/** null = 跟随设备方向；true/false = 用户手动指定，转屏后自动回到跟随 */
const manualRotate = ref<boolean | null>(null);
/** 手动指定优先：哪怕触摸能力识别错了，用户也能自己切到横屏排版 */
const shouldRotate = computed(() => manualRotate.value ?? (isTouch.value && portrait.value));

let orientationQuery: MediaQueryList | null = null;

function onOrientationChange(e: MediaQueryListEvent) {
  portrait.value = e.matches;
  // 方向一变就回到跟随：手动强制横屏排版后转屏，不重置会一直侧躺着
  manualRotate.value = null;
}

/**
 * 手动在「横屏排版」和「原始竖屏」之间切换。
 * 系统开了方向锁定时，用户把手机横过来页面也不会转，需要这个口子回到竖屏滚动。
 */
function toggleRotate() {
  manualRotate.value = !shouldRotate.value;
}

function close() {
  emit('close');
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') close();
}

/**
 * 全屏真正生效之后再锁方向：紧跟 requestFullscreen 的 Promise 调用会被直接拒绝，
 * 所以放进 fullscreenchange 回调。锁失败也不影响使用，
 * zoom-rotate 已经把内容按横屏排好，用户自己转过来一样看全。
 */
function lockLandscape() {
  // ScreenOrientation.lock 不在 TS 标准库里，单独声明；
  // screen.orientation 本身在少数内核上也可能不存在，整条链都要可选：
  // lock 缺失时 ?.() 返回 undefined，直接 .catch 会抛 TypeError
  const orientation = screen.orientation as
    | (ScreenOrientation & { lock?: (o: 'landscape') => Promise<void> })
    | undefined;
  // 失败也不影响使用：zoom-rotate 已经把内容按横屏排好，用户手动转过来一样看全
  orientation?.lock?.('landscape')?.catch(() => {});
}

/** 用户按 ESC 或返回手势退出全屏时，一并关掉弹窗 */
function onFullscreenChange() {
  if (document.fullscreenElement) {
    isFullscreen.value = true;
    lockLandscape();
  } else if (isFullscreen.value) {
    close();
  }
}

onMounted(() => {
  document.body.style.overflow = 'hidden';
  document.addEventListener('keydown', onKeydown);
  document.addEventListener('fullscreenchange', onFullscreenChange);

  isTouch.value = (navigator.maxTouchPoints ?? 0) > 0 || 'ontouchstart' in window;
  orientationQuery = window.matchMedia('(orientation: portrait)');
  portrait.value = orientationQuery.matches;
  // iOS 13 及以下的 WKWebView（旧版微信）没有 addEventListener，只有废弃的 addListener，
  // 直接调会抛错并中断后面全部初始化
  if (typeof orientationQuery.addEventListener === 'function') {
    orientationQuery.addEventListener('change', onOrientationChange);
  } else {
    orientationQuery.addListener(onOrientationChange);
  }

  if (!isTouch.value) return;
  if (document.fullscreenElement) {
    isFullscreen.value = true;
    lockLandscape();
    return;
  }
  // onMounted 是紧跟着 click 的微任务，此刻请求仍在用户手势有效期内。
  // 不放在 await nextTick 之后：那样会被推后一个微任务，部分浏览器会判定手势已失效。
  panel.value?.requestFullscreen().catch(() => {});
});

onBeforeUnmount(() => {
  document.body.style.overflow = '';
  document.removeEventListener('keydown', onKeydown);
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  // 两种监听接口都尝试移除，不依赖上面实际用的是哪种
  orientationQuery?.removeEventListener?.('change', onOrientationChange);
  orientationQuery?.removeListener?.(onOrientationChange);
  try {
    screen.orientation.unlock();
  } catch {
    /* 未锁定过时调用会抛错，忽略 */
  }
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
});
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-6"
    @click.self="close"
  >
    <div
      ref="panel"
      role="dialog"
      aria-modal="true"
      :aria-label="`最近 ${draws.length} 期走势图，放大查看`"
      class="flex w-full flex-col overflow-hidden bg-panel shadow-2xl"
      :class="[
        shouldRotate ? 'zoom-rotate' : '',
        isFullscreen ? 'h-full max-w-none rounded-none' : 'max-h-[94vh] max-w-[1600px] rounded-xl',
      ]"
    >
      <div class="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
        <div class="min-w-0">
          <h2 class="text-sm font-semibold">最近 {{ draws.length }} 期走势</h2>
          <p class="mt-0.5 text-xs text-muted">每一期都是独立事件，点的位置不预示下一期。</p>
        </div>
        <button
          type="button"
          class="btn-secondary min-h-9 shrink-0 px-2.5 text-xs"
          @click="close"
        >
          关闭
        </button>
      </div>

      <div class="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain p-1.5">
        <TrendGrid :draws="draws" expanded />
        <p class="px-1.5 pb-1 pt-2 text-xs leading-5 text-muted">
          数据来源：中国福利彩票官网公开开奖数据。仅供娱乐参考，不构成投注建议。
        </p>
      </div>
    </div>

    <!-- 切换和关闭都放在旋转面板之外：跟着面板一起转的话，按钮文字会侧躺，根本没法点 -->
    <div class="absolute right-3 top-3 z-20 flex items-center gap-2">
      <button
        v-if="portrait"
        type="button"
        class="rounded-full bg-black/70 px-3 py-2 text-xs font-medium text-white"
        @click="toggleRotate"
      >
        {{ shouldRotate ? '恢复竖屏' : '横屏排版' }}
      </button>
      <button
        type="button"
        class="rounded-full bg-black/70 px-3 py-2 text-xs font-medium text-white"
        @click="close"
      >
        关闭
      </button>
    </div>

    <p
      v-if="shouldRotate"
      class="pointer-events-none absolute inset-x-0 bottom-8 z-10 mx-auto w-max rounded-full bg-black/75 px-4 py-2 text-center text-xs leading-5 text-white"
    >
      画面已按横屏排版，请把手机横过来
    </p>
  </div>
</template>
