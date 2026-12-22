<script setup lang="ts">
import { Star } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { MEMBERSHIP_MENU } from '@/features/watchlist/membership-menu'
import MembershipItems from '@/features/watchlist/MembershipItems.vue'
import { useWatchlist } from '@/stores/watchlist'
import { cn } from '@/ui/cn'
import Tooltip from '@/ui/tooltip/Tooltip'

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
    <Tooltip :text="inAny ? '已在自選' : '加入自選'">
      <DropdownMenuTrigger
        :aria-label="inAny ? '已在自選，調整群組' : '加入自選'"
        class="grid size-7 shrink-0 place-items-center rounded-md text-subtle-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
      >
        <Star :class="cn('size-4', inAny && 'fill-current text-primary')" />
      </DropdownMenuTrigger>
    </Tooltip>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="4"
        :collision-padding="8"
        :class="MEMBERSHIP_MENU"
      >
        <!-- 釘選 has its own button beside the star. -->
        <MembershipItems :instrument-id="instrumentId" :label="label" :with-pinned="false" />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
