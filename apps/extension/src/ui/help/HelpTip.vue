<script setup lang="ts">
import { CircleQuestionMark } from '@lucide/vue'
import { PopoverClose, PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'

import Tooltip from '../tooltip/Tooltip'

import type { Help } from './types'

/**
 * The `?` beside a chart's or table's title: a press opens how to read it. For figures that need
 * interpreting, not for definitions (those stay on hover and in the footnote). Not modal; reka
 * closes it on Esc or a press outside, and the page's own Esc leaves an open layer alone
 * (`app/navigation.ts`). reka names the panel after the button. Same surface as the menus, no entrance animation (DESIGN.md).
 */
defineProps<{ help: Help }>()
</script>

<template>
  <PopoverRoot>
    <Tooltip :text="`${help.title}怎麼看`">
      <PopoverTrigger
        class="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-subtle-foreground transition-colors hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
        :aria-label="`${help.title}怎麼看`"
      >
        <CircleQuestionMark class="size-3.5" aria-hidden="true" />
      </PopoverTrigger>
    </Tooltip>
    <PopoverPortal>
      <PopoverContent
        align="start"
        :side-offset="4"
        :collision-padding="8"
        class="scroll-y z-20 max-h-(--reka-popover-content-available-height) w-76 max-w-(--reka-popover-content-available-width) rounded-lg border bg-surface-raised p-3 text-xs leading-relaxed text-foreground shadow-lg outline-none"
      >
        <p class="font-medium">{{ help.title }}怎麼看</p>
        <p class="mt-1 text-muted-foreground">{{ help.answers }}</p>
        <dl class="mt-2 space-y-1.5">
          <div v-for="reading in help.readings" :key="reading.see">
            <dt class="font-medium">{{ reading.see }}</dt>
            <dd class="text-muted-foreground">{{ reading.means }}</dd>
          </div>
        </dl>
        <p class="mt-2 border-t pt-2 text-2xs text-subtle-foreground">{{ help.caution }}</p>
        <PopoverClose class="sr-only">關閉說明</PopoverClose>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
