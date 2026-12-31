<script setup lang="ts">
import { computed } from 'vue'

import { DEFAULT_SETTINGS, useSettings } from '@/stores/settings'
import PageHeader from '@/ui/page/PageHeader.vue'

import SettingCheckRow from './SettingCheckRow.vue'
import { WORK_OPTIONS } from './work-options'

/** Work mode (DESIGN.md 低調模式): its switch, what goes with it, and the ways to switch it. */
const emit = defineEmits<{ back: [] }>()

const store = useSettings()
const current = computed(() => store.settings.value ?? DEFAULT_SETTINGS)

const heading = 'flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground'
</script>

<template>
  <article>
    <PageHeader title="低調模式" @back="emit('back')">
      <template #subtitle>只存在這台電腦，不會同步</template>
    </PageHeader>
    <ul class="border-t">
      <SettingCheckRow
        name="開啟低調模式"
        note="上班時用：整個介面換成單色、等寬字的 terminal 樣式，自選清單像程式輸出"
        :model-value="current.workMode"
        @update:model-value="store.set('workMode', $event)"
      />
    </ul>
    <section aria-labelledby="work-options">
      <h2 id="work-options" :class="heading">開啟時一起套用</h2>
      <ul class="border-t">
        <SettingCheckRow
          v-for="option in WORK_OPTIONS"
          :key="option.key"
          :name="option.label"
          :note="option.hint"
          :model-value="current[option.key]"
          @update:model-value="store.set(option.key, $event)"
        />
      </ul>
    </section>
    <section aria-labelledby="work-shortcut">
      <h2 id="work-shortcut" :class="heading">快速開關</h2>
      <div class="px-3 pb-3 text-2xs text-pretty text-muted-foreground">
        <p>快捷鍵預設 Alt+Shift+L，可在 chrome://extensions/shortcuts 更改。</p>
        <p>側邊欄按右下角的 &gt;_ 按鈕；彈出視窗在右下角的「⋯」裡。</p>
      </div>
    </section>
  </article>
</template>
