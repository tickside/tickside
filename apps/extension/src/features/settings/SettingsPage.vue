<script setup lang="ts">
import { computed } from 'vue'

import type { Surface } from '@/platform/surface-switch'
import { DEFAULT_SETTINGS, useSettings, type Settings } from '@/stores/settings'
import { cn } from '@/ui/cn'
import PageHeader from '@/ui/page/PageHeader.vue'

import BackupSection from './BackupSection.vue'
import ExtendedHoursSection from './ExtendedHoursSection.vue'

/**
 * Preferences that follow the account (`stores/settings`), applied at once by `app/theme.ts`,
 * and the backup of the user's data. Per-view choices (columns, chart panes) stay where they are
 * made.
 */
const props = defineProps<{ surface: Surface }>()
const emit = defineEmits<{ back: []; openSidepanel: [] }>()

const store = useSettings()
const theme = computed(() => (store.settings.value ?? DEFAULT_SETTINGS).theme)
const trend = computed(() => (store.settings.value ?? DEFAULT_SETTINGS).trend)

const THEMES: { id: Settings['theme']; label: string }[] = [
  { id: 'system', label: '跟隨系統' },
  { id: 'light', label: '淺色' },
  { id: 'dark', label: '深色' },
]
const TRENDS: { id: Settings['trend']; label: string }[] = [
  { id: 'red-up', label: '紅漲綠跌' },
  { id: 'green-up', label: '綠漲紅跌' },
]

const segment = (active: boolean) =>
  cn(
    'h-6 rounded-md px-2.5 text-xs transition-colors',
    active
      ? 'bg-accent font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  )
const heading = 'flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground'
</script>

<template>
  <article>
    <PageHeader title="設定" @back="emit('back')" />
    <section aria-labelledby="settings-display" class="border-t">
      <h2 id="settings-display" :class="heading">外觀</h2>
      <div class="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 px-3 pb-3 text-xs">
        <span id="settings-theme">主題</span>
        <div class="flex flex-wrap gap-1" role="radiogroup" aria-labelledby="settings-theme">
          <button
            v-for="t in THEMES"
            :key="t.id"
            type="button"
            role="radio"
            :aria-checked="theme === t.id"
            :class="segment(theme === t.id)"
            @click="store.set('theme', t.id)"
          >
            {{ t.label }}
          </button>
        </div>
        <span id="settings-trend">漲跌顏色</span>
        <div class="flex flex-wrap gap-1" role="radiogroup" aria-labelledby="settings-trend">
          <button
            v-for="t in TRENDS"
            :key="t.id"
            type="button"
            role="radio"
            :aria-checked="trend === t.id"
            :class="segment(trend === t.id)"
            @click="store.set('trend', t.id)"
          >
            {{ t.label }}
          </button>
        </div>
      </div>
    </section>
    <ExtendedHoursSection />
    <BackupSection :surface="props.surface" @open-sidepanel="emit('openSidepanel')" />
  </article>
</template>
