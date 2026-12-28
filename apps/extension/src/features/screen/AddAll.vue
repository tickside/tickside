<script setup lang="ts">
import { Plus } from '@lucide/vue'
import { computed, ref } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { MAX_ITEMS_PER_GROUP } from '@/domain/watchlist'
import { addItems } from '@/features/watchlist/batch-actions'
import { useWatchlist } from '@/stores/watchlist'
import { Button } from '@/ui/button'
import { buttonVariants } from '@/ui/button/variants'
import PanelPopover from '@/ui/popover/PanelPopover.vue'
import SelectField from '@/ui/select/SelectField.vue'

/**
 * All that was found into a group, which can be hundreds: says how many and where to before
 * anything is added (DESIGN.md「刪除的確認與 Toast」).
 */
const props = defineProps<{ ids: readonly InstrumentId[] }>()

const watchlist = useWatchlist()
const open = ref(false)
/** Picked here, for this once: the watchlist stays at the group it shows. */
const picked = ref<string | null>(null)
const group = computed(
  () =>
    watchlist.groups.value?.find(({ id }) => id === picked.value) ?? watchlist.activeGroup.value,
)
function onOpen(next: boolean) {
  open.value = next
  picked.value = null
}
const options = computed(() => [
  {
    options: (watchlist.groups.value ?? []).map(({ id, name, items }) => ({
      value: id,
      label: `${name}（${items.length} 檔）`,
    })),
  },
])
const chosen = computed({
  get: () => group.value?.id ?? '',
  set: (id: string) => (picked.value = id),
})
const fresh = computed(() => {
  const present = new Set(group.value?.items)
  return props.ids.filter((id) => !present.has(id))
})
const room = computed(() => MAX_ITEMS_PER_GROUP - (group.value?.items.length ?? 0))
const fits = computed(() => fresh.value.length <= room.value)
const note = computed(() => {
  const already = props.ids.length - fresh.value.length
  if (fresh.value.length === 0) return '這些股票都已經在裡面了'
  if (!fits.value) {
    const left = room.value > 0 ? `只剩 ${room.value} 個空位` : '已經滿了'
    return `每個群組最多 ${MAX_ITEMS_PER_GROUP} 檔，這個群組${left}。先加條件篩少一點，或換一個群組`
  }
  return already > 0 ? `其中 ${already} 檔已經在裡面，不會重複加入` : ''
})
function add(close: () => void) {
  if (group.value) addItems(group.value.id, [...props.ids])
  close()
}
</script>

<template>
  <PanelPopover
    :open="open"
    label="全部加入群組"
    align="end"
    :trigger-class="buttonVariants({ variant: 'ghost', size: 'sm' })"
    content-class="w-64"
    @update:open="onOpen"
  >
    <template #trigger><Plus class="size-3.5" />全部加入</template>
    <template #default="{ close }">
      <div class="p-3">
        <p class="font-medium">把這 {{ ids.length }} 檔加入</p>
        <SelectField v-model="chosen" :groups="options" label="加入哪個群組" class="mt-2 w-full" />
        <p v-if="note" class="mt-2 text-xs text-muted-foreground">{{ note }}</p>
        <div class="mt-3 flex justify-end gap-1">
          <Button variant="ghost" size="sm" @click="close">取消</Button>
          <Button size="sm" :disabled="!fits || fresh.length === 0" @click="add(close)">
            加入{{ fits && fresh.length > 0 ? ` ${fresh.length} 檔` : '' }}
          </Button>
        </div>
      </div>
    </template>
  </PanelPopover>
</template>
