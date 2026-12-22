<script setup lang="ts">
import { computed } from 'vue'

import { useOnboarding } from '@/stores/onboarding'
import { DEFAULT_SETTINGS, useSettings, type Settings } from '@/stores/settings'
import Button from '@/ui/button/Button.vue'
import PageHeader from '@/ui/page/PageHeader.vue'
import SegmentedControl from '@/ui/segmented/SegmentedControl.vue'

import BackupSection from './BackupSection.vue'
import ExtendedHoursSection from './ExtendedHoursSection.vue'

/**
 * Preferences that follow the account (`stores/settings`), applied at once by `app/theme.ts`,
 * and the backup of the user's data. Per-view choices (columns, chart panes) stay where they are
 * made.
 */
const emit = defineEmits<{ back: [] }>()

const store = useSettings()
const theme = computed(() => (store.settings.value ?? DEFAULT_SETTINGS).theme)
const trend = computed(() => (store.settings.value ?? DEFAULT_SETTINGS).trend)
const current = computed(() => store.settings.value ?? DEFAULT_SETTINGS)

const THEMES: { value: Settings['theme']; label: string }[] = [
  { value: 'system', label: '跟隨系統' },
  { value: 'light', label: '淺色' },
  { value: 'dark', label: '深色' },
]
const TRENDS: { value: Settings['trend']; label: string }[] = [
  { value: 'red-up', label: '紅漲綠跌' },
  { value: 'green-up', label: '綠漲紅跌' },
]
const WORK_MODES: { value: 'off' | 'on'; label: string }[] = [
  { value: 'off', label: '關' },
  { value: 'on', label: '開' },
]
type WorkOption = 'workAlias' | 'workMaskAmounts' | 'workHideBadge' | 'workCoverAway'
const WORK_OPTIONS: { key: WorkOption; label: string; hint: string }[] = [
  {
    key: 'workAlias',
    label: '自選用代稱取代股票名稱',
    hint: '每檔固定一個像服務名稱的代稱（例如 north-api-7f3）；游標移到那一列就顯示真名',
  },
  {
    key: 'workMaskAmounts',
    label: '遮住帳務金額與股數',
    hint: '按眼睛可以暫時顯示，到這次關閉為止',
  },
  { key: 'workHideBadge', label: '工具列圖示不顯示數字', hint: '加權指數的漲跌幅' },
  {
    key: 'workCoverAway',
    label: '游標離開側邊欄時蓋上自選',
    hint: '在其他頁面時，游標一離開就蓋上 terminal 樣式的自選，移回來立刻恢復；只在側邊欄有效',
  },
]

// The tour runs on the home screen: going back is the way there (ADR 0023).
const onboarding = useOnboarding()
function replayTour() {
  onboarding.replayTour()
  emit('back')
}

const heading = 'flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground'
</script>

<template>
  <article>
    <PageHeader title="設定" @back="emit('back')" />
    <section aria-labelledby="settings-display" class="border-t">
      <h2 id="settings-display" :class="heading">外觀</h2>
      <div class="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 px-3 pb-3 text-xs">
        <span id="settings-theme">主題</span>
        <SegmentedControl
          :model-value="theme"
          :options="THEMES"
          labelledby="settings-theme"
          @update:model-value="store.set('theme', $event)"
        />
        <span id="settings-trend">漲跌顏色</span>
        <SegmentedControl
          :model-value="trend"
          :options="TRENDS"
          labelledby="settings-trend"
          @update:model-value="store.set('trend', $event)"
        />
      </div>
    </section>
    <section aria-labelledby="settings-watchlist" class="border-t">
      <h2 id="settings-watchlist" :class="heading">自選</h2>
      <label class="flex items-start gap-2 px-3 pb-3 text-xs">
        <input
          type="checkbox"
          :checked="current.watchlistChanges"
          class="mt-0.5 size-3.5 shrink-0 accent-primary scheme-light dark:scheme-dark"
          @change="store.set('watchlistChanges', ($event.target as HTMLInputElement).checked)"
        />
        <span
          >在清單上方顯示今天有哪幾檔異常<span class="block text-2xs text-muted-foreground"
            >和每檔自己平常比，漲跌、成交量、法人、融資有沒有少見的情況；關掉就不會抓這些資料</span
          ></span
        >
      </label>
    </section>
    <section aria-labelledby="settings-work" class="border-t">
      <h2 id="settings-work" :class="heading">低調模式</h2>
      <div class="px-3 pb-3 text-xs">
        <div class="grid grid-cols-[auto_1fr] items-center gap-x-3">
          <span id="settings-work-mode">上班時用</span>
          <SegmentedControl
            :model-value="current.workMode ? 'on' : 'off'"
            :options="WORK_MODES"
            labelledby="settings-work-mode"
            @update:model-value="store.set('workMode', $event === 'on')"
          />
        </div>
        <p class="mt-1.5 text-2xs text-muted-foreground">
          整個介面換成單色、等寬字的 terminal 樣式，自選清單像程式輸出；只存在這台電腦。快捷鍵預設
          Alt+Shift+L（可在 chrome://extensions/shortcuts 更改），側邊欄也可以按右下角的 >_
          按鈕（彈出視窗在「⋯」裡）切換。
        </p>
        <fieldset class="mt-2 space-y-1" aria-label="低調模式的細項">
          <label v-for="option in WORK_OPTIONS" :key="option.key" class="flex items-start gap-2">
            <input
              type="checkbox"
              :checked="current[option.key]"
              class="mt-0.5 size-3.5 shrink-0 accent-primary scheme-light dark:scheme-dark"
              @change="store.set(option.key, ($event.target as HTMLInputElement).checked)"
            />
            <span
              >{{ option.label
              }}<span class="block text-2xs text-muted-foreground">{{ option.hint }}</span></span
            >
          </label>
        </fieldset>
      </div>
    </section>
    <ExtendedHoursSection />
    <BackupSection />
    <section aria-labelledby="settings-tour" class="border-t">
      <h2 id="settings-tour" :class="heading">新手導覽</h2>
      <div class="flex items-center justify-between gap-3 px-3 pb-3 text-xs">
        <p class="text-muted-foreground">再看一次首頁各區塊的介紹，回到首頁就會開始。</p>
        <Button variant="outline" size="sm" @click="replayTour">重新播放</Button>
      </div>
    </section>
  </article>
</template>
