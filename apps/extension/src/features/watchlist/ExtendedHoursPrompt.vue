<script setup lang="ts">
import { ref } from 'vue'

import { useNasdaqAccess } from '@/queries/extended-quotes'
import { useUi } from '@/stores/ui'
import { Button } from '@/ui/button'
import { toast } from '@/ui/toast/toast'

/**
 * The one-time offer of US extended-hours prices (ADR 0016): the optional Nasdaq permission.
 * Shown by the watchlist under a group holding US securities while the permission is missing,
 * until granted or turned down; Settings keeps offering it, also after a revocation.
 */
const access = useNasdaqAccess()
const ui = useUi()
const declined = ref(false)

/** No await before `access.request()`: the browser needs this click's gesture. */
async function allow() {
  declined.value = false
  declined.value = !(await access.request())
}

function dismiss() {
  ui.set('nasdaqPromptDismissed', true)
  toast('之後可以在「設定」開啟美股盤前、盤後與夜間的價格')
}
</script>

<template>
  <section aria-label="美股盤前、盤後與夜間的價格" class="border-t px-3 py-2.5">
    <p class="text-xs text-muted-foreground">
      美股盤前、盤後與夜間的成交來自 Nasdaq，漲跌會顯示在代號旁。按「允許」後 Chrome
      的視窗會寫「讀取以及變更你在 api.nasdaq.com 的資料」；tickside 只用它查美股的最新成交。
    </p>
    <div class="mt-2 flex items-center gap-1">
      <Button variant="outline" size="sm" @click="allow">允許</Button>
      <Button variant="ghost" size="sm" @click="dismiss">不再提示</Button>
      <p v-if="declined" class="ml-1 min-w-0 text-2xs text-subtle-foreground" aria-live="polite">
        沒有取得授權。想看時再按一次。
      </p>
    </div>
  </section>
</template>
