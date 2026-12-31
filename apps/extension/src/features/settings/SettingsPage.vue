<script setup lang="ts">
import { computed } from 'vue'

import { useOnboarding } from '@/stores/onboarding'
import { DEFAULT_SETTINGS, useSettings, type Settings } from '@/stores/settings'
import Button from '@/ui/button/Button.vue'
import PageHeader from '@/ui/page/PageHeader.vue'
import SegmentedControl from '@/ui/segmented/SegmentedControl.vue'

import BackupRow from './BackupRow.vue'
import ExtendedHoursRow from './ExtendedHoursRow.vue'
import SettingCheckRow from './SettingCheckRow.vue'
import SettingRow from './SettingRow.vue'
import WorkModeRow from './WorkModeRow.vue'

/**
 * Preferences that follow the account (`stores/settings`), applied at once by `app/theme.ts`,
 * and the backup of the user's data. Per-view choices (columns, chart panes) stay where they are
 * made. One row each: what a setting has more to say or to set goes on a page of its own (`work`).
 */
const emit = defineEmits<{ back: []; work: [] }>()

const store = useSettings()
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

// The tour runs on the home screen: going back is the way there (ADR 0023).
const onboarding = useOnboarding()
function replayTour() {
  onboarding.replayTour()
  emit('back')
}
</script>

<template>
  <article>
    <PageHeader title="設定" @back="emit('back')" />
    <ul class="border-t">
      <SettingRow v-slot="{ nameId }" name="主題">
        <SegmentedControl
          :model-value="current.theme"
          :options="THEMES"
          :labelledby="nameId"
          @update:model-value="store.set('theme', $event)"
        />
      </SettingRow>
      <SettingRow v-slot="{ nameId }" name="漲跌顏色">
        <SegmentedControl
          :model-value="current.trend"
          :options="TRENDS"
          :labelledby="nameId"
          @update:model-value="store.set('trend', $event)"
        />
      </SettingRow>
      <SettingCheckRow
        name="今日焦點與個股標籤"
        note="自選清單上方列出今天有變化的股票，個股頁的標題下列出這檔的特徵；關掉就不會抓這些資料"
        :model-value="current.watchlistChanges"
        @update:model-value="store.set('watchlistChanges', $event)"
      />
      <WorkModeRow @open="emit('work')" />
      <ExtendedHoursRow />
      <BackupRow />
      <SettingRow name="新手導覽" note="再看一次首頁各區塊的介紹，回到首頁就會開始">
        <Button variant="outline" size="sm" @click="replayTour">重新播放</Button>
      </SettingRow>
    </ul>
  </article>
</template>
