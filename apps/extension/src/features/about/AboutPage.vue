<script setup lang="ts">
import { extensionVersion } from '@/platform/extension-info'
import PageHeader from '@/ui/page/PageHeader.vue'

const emit = defineEmits<{ back: [] }>()

const SOURCES = [
  '臺灣證券交易所（基本市況報導、OpenAPI）',
  '證券櫃檯買賣中心（OpenAPI）',
  'Yahoo 奇摩股市',
  '臺灣集中保管結算所（開放資料）',
]
</script>

<template>
  <article>
    <PageHeader title="關於 tickside" @back="emit('back')">
      <template #subtitle>版本 {{ extensionVersion() }}</template>
    </PageHeader>
    <section aria-labelledby="about-sources" class="border-t">
      <h2
        id="about-sources"
        class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
      >
        資料來源
      </h2>
      <ul class="space-y-1 px-3 pb-2 text-xs">
        <li v-for="source in SOURCES" :key="source">{{ source }}</li>
      </ul>
      <p class="px-3 pb-3 text-2xs text-subtle-foreground">
        行情與資料僅供參考，可能延遲或有誤，不構成投資建議。
      </p>
    </section>
    <section aria-labelledby="about-licenses" class="border-t">
      <h2
        id="about-licenses"
        class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
      >
        第三方授權
      </h2>
      <!-- Required by the Lightweight Charts license (Apache 2.0 NOTICE + link, README §License). -->
      <div class="px-3 pb-3 text-xs">
        <p>TradingView Lightweight Charts™</p>
        <p class="text-muted-foreground">
          Copyright (c) 2025 TradingView, Inc.
          <a
            href="https://www.tradingview.com/"
            target="_blank"
            rel="noopener"
            class="underline underline-offset-2 hover:text-foreground"
            >https://www.tradingview.com/</a
          >
        </p>
        <p class="mt-1 text-2xs text-subtle-foreground">Apache License 2.0</p>
      </div>
    </section>
  </article>
</template>
