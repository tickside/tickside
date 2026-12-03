<script setup lang="ts">
import { change, changeRatio } from '@/domain/quote'
import { TAIEX, TPEX_INDEX } from '@/domain/symbol'
import { useQuotes } from '@/queries/quotes'
import { formatPercent, formatPrice, formatSigned, trendClass } from '@/ui/format'

const INDICES = [
  { id: TAIEX, label: '加權' },
  { id: TPEX_INDEX, label: '櫃買' },
] as const

const { data, error } = useQuotes(INDICES.map((index) => index.id))
</script>

<template>
  <section class="grid grid-cols-2 gap-2">
    <div v-for="index in INDICES" :key="index.id" class="rounded-md border bg-surface px-3 py-2">
      <div class="text-xs text-muted-foreground">{{ index.label }}</div>
      <template v-if="data?.[index.id]">
        <div class="text-lg font-semibold tabular-nums">
          {{ formatPrice(data[index.id]?.price) }}
        </div>
        <div class="text-xs tabular-nums" :class="trendClass(change(data[index.id]!))">
          {{ formatSigned(change(data[index.id]!)) }}
          ({{ formatPercent(changeRatio(data[index.id]!)) }})
        </div>
      </template>
      <div v-else class="text-lg text-muted-foreground">{{ error ? '無法取得' : '載入中…' }}</div>
    </div>
  </section>
</template>
