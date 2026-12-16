<script setup lang="ts">
import { computed } from 'vue'

import { DEFAULT_SETTINGS, useSettings, type Settings } from '@/stores/settings'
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

const THEMES: { value: Settings['theme']; label: string }[] = [
  { value: 'system', label: '跟隨系統' },
  { value: 'light', label: '淺色' },
  { value: 'dark', label: '深色' },
]
const TRENDS: { value: Settings['trend']; label: string }[] = [
  { value: 'red-up', label: '紅漲綠跌' },
  { value: 'green-up', label: '綠漲紅跌' },
]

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
    <ExtendedHoursSection />
    <BackupSection />
  </article>
</template>
