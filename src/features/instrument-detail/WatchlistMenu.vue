<script setup lang="ts">
import { Star } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'

import type { InstrumentId } from '@/domain/instrument'
import MembershipItems from '@/features/watchlist/MembershipItems.vue'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'

/**
 * The detail page's star: the same membership menu a right-click opens on market rows. One
 * instrument at a time, so a click opens the full menu rather than quick-adding.
 */
const props = defineProps<{ instrumentId: InstrumentId; label: string }>()

const watchlist = useWatchlist()
const inAny = computed(() =>
  (watchlist.groups.value ?? []).some((group) => group.items.includes(props.instrumentId)),
)
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      :aria-label="inAny ? '已在自選，調整群組' : '加入自選'"
      :title="inAny ? '已在自選' : '加入自選'"
      class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
    >
      <Star :class="cn('size-4', inAny && 'fill-current text-primary')" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="4"
        :collision-padding="8"
        class="z-20 max-h-(--reka-dropdown-menu-content-available-height) max-w-56 min-w-40 overflow-y-auto rounded-lg border bg-surface-raised p-1 text-sm shadow-lg"
      >
        <MembershipItems :instrument-id="instrumentId" :label="label" />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
