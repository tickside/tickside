<script setup lang="ts">
import { extensionVersion } from '@/platform/extension-info'
import PageHeader from '@/ui/page/PageHeader.vue'

const emit = defineEmits<{ back: [] }>()

const SOURCES = [
  '臺灣證券交易所',
  '證券櫃檯買賣中心',
  '臺灣期貨交易所',
  'Yahoo 奇摩股市',
  '臺灣集中保管結算所',
]

/** Used only after the user allows each one (ADR 0014); the host is what Chrome's dialog shows. */
const OPTIONAL_SOURCES = [
  '集保的股權分散表查詢（www.tdcc.com.tw）',
  'Nasdaq：美股盤前、盤後與夜間成交（api.nasdaq.com）',
  'CMoney 股市爆料同學會：類股的族群，只在 tickside 裡顯示，不轉載（www.cmoney.tw）',
]

/**
 * What tickside does with data, stated as it is (vision.md「上架與來源的使用條款」): no server,
 * no analytics, storage in the user's own browser and Google account, requests straight to the
 * sources. Plain words for users; the storage areas behind each line are listed in README
 * 「隱私」. Change a line only when the behaviour changes.
 */
const STATEMENTS = [
  '完全免費，沒有廣告，也沒有付費功能。',
  'tickside 沒有伺服器，也不追蹤你怎麼使用它，開發者看不到你的任何資料。',
  '你的設定、自選、提醒和帳務都存在瀏覽器裡。登入 Chrome 並開啟同步時，會透過你自己的 Google 帳號同步到其他電腦；沒開同步就只留在這台電腦。',
  '上次的報價、查過的籌碼這類暫存資料，只留在這台電腦，讓下次打開更快。',
  '行情由你的瀏覽器直接向各資料來源查詢，就像你自己打開它們的網站一樣，對方看得到你的 IP。查詢集保時，會一併帶上你瀏覽器裡集保網站的 cookie。',
]
</script>

<template>
  <article>
    <PageHeader title="關於 tickside" @back="emit('back')">
      <template #subtitle>版本 {{ extensionVersion() }}</template>
    </PageHeader>
    <section aria-labelledby="about-privacy" class="border-t">
      <h2
        id="about-privacy"
        class="flex h-8 items-center px-3 text-2xs font-medium text-muted-foreground"
      >
        免費與隱私
      </h2>
      <ul class="space-y-1.5 px-3 pb-3 text-xs">
        <li v-for="line in STATEMENTS" :key="line">{{ line }}</li>
      </ul>
    </section>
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
      <p class="px-3 pb-1 text-2xs text-muted-foreground">要你另外允許才會使用：</p>
      <ul class="space-y-1 px-3 pb-2 text-xs">
        <li v-for="source in OPTIONAL_SOURCES" :key="source">{{ source }}</li>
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
