<script setup lang="ts">
import { PanelRight, PanelTop } from '@lucide/vue'

import IndexStrip from '@/features/market-overview/IndexStrip.vue'
import { switchSurface, type Surface } from '@/platform/surface-switch'
import { Button } from '@/ui/button'

const props = defineProps<{ surface: Surface }>()
</script>

<template>
  <div
    class="flex flex-col bg-background"
    :class="props.surface === 'popup' ? 'h-[560px] w-[400px]' : 'h-screen w-full'"
  >
    <main class="flex-1 overflow-y-auto p-3">
      <IndexStrip />
    </main>
    <footer
      class="flex items-center justify-between border-t px-2 py-1 text-xs text-muted-foreground"
    >
      <span>tickside</span>
      <Button
        v-if="props.surface === 'popup'"
        variant="ghost"
        size="sm"
        @click="switchSurface('sidepanel')"
      >
        <PanelRight class="size-3.5" />在側邊欄開啟
      </Button>
      <Button v-else variant="ghost" size="sm" @click="switchSurface('popup')">
        <PanelTop class="size-3.5" />改回彈出視窗
      </Button>
    </footer>
  </div>
</template>
