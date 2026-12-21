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
const workMode = computed(() => (store.settings.value ?? DEFAULT_SETTINGS).workMode)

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
        <span id="settings-work-mode">低調模式</span>
        <SegmentedControl
          :model-value="workMode ? 'on' : 'off'"
          :options="WORK_MODES"
          labelledby="settings-work-mode"
          @update:model-value="store.set('workMode', $event === 'on')"
        />
        <p class="col-start-2 text-2xs text-muted-foreground">
          上班時用：漲跌不分紅綠、帳務金額遮住、工具列不顯示數字。快捷鍵預設
          Alt+Shift+L，也可以從右下角「⋯」切換。
        </p>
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
