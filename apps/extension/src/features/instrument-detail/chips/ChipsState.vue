<script setup lang="ts">
import { describeFailure } from '@/queries/errors'
import ErrorState from '@/ui/loading/ErrorState.vue'
import Skeleton from '@/ui/loading/Skeleton.vue'

/**
 * What a 籌碼 section shows while it has no figures: skeleton rows while loading (the layout is
 * fixed), the failure with a retry, or one line saying the source has nothing.
 */
defineProps<{
  pending: boolean
  error: unknown
  errorTitle: string
  empty: string
  /** Skeleton rows, roughly the table's own. */
  rows?: number
}>()
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div v-if="pending" class="space-y-2.5 px-3 py-1" aria-label="載入中">
    <div v-for="n in rows ?? 4" :key="n" class="flex justify-between gap-3">
      <Skeleton class="h-3 w-10" />
      <Skeleton class="h-3 w-40" />
    </div>
  </div>
  <ErrorState
    v-else-if="error"
    :title="errorTitle"
    :detail="describeFailure(error)"
    @retry="emit('retry')"
  />
  <p v-else class="px-3 pb-3 text-xs text-muted-foreground">{{ empty }}</p>
</template>
