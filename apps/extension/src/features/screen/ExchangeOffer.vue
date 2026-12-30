<script setup lang="ts">
import { Button } from '@/ui/button'

/**
 * Minutes of asking, once agreed to: the exchanges a day at a time, for closes when Yahoo cannot be
 * reached, which can be tried again, and for reports only they have; or Yahoo a stock at a time,
 * which has a `note` and an `action` of its own.
 */
defineProps<{ offer: { text: string; retrying?: boolean; note?: string; action?: string } }>()
const emit = defineEmits<{ agree: []; retry: [] }>()
</script>

<template>
  <div class="px-3 pb-3">
    <p class="text-xs font-medium">{{ offer.text }}</p>
    <p class="mt-0.5 text-2xs text-muted-foreground">
      {{ offer.note ?? '交易所一次只給一天的資料，所以要等。離開選股會暫停，回來再接著下載。' }}
    </p>
    <div class="mt-2 flex gap-1">
      <Button size="sm" @click="emit('agree')">{{ offer.action ?? '從交易所下載' }}</Button>
      <Button
        v-if="offer.retrying !== undefined"
        variant="ghost"
        size="sm"
        :disabled="offer.retrying"
        @click="emit('retry')"
        >{{ offer.retrying ? '重新載入中' : '再試一次' }}</Button
      >
    </div>
  </div>
</template>
