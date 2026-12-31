<script setup lang="ts">
import { Check } from '@lucide/vue'
import { ref } from 'vue'

import { useNasdaqAccess } from '@/queries/extended-quotes'
import { Button } from '@/ui/button'

import SettingRow from './SettingRow.vue'

/**
 * The optional Nasdaq permission for US extended-hours prices (ADR 0016), always offered here:
 * the watchlist's offer can be turned down, and the permission revoked at chrome://extensions.
 */
const access = useNasdaqAccess()
const declined = ref(false)

/** No await before `access.request()`: the browser needs this click's gesture. */
async function allow() {
  declined.value = false
  declined.value = !(await access.request())
}
</script>

<template>
  <SettingRow
    name="美股盤前、盤後與夜間"
    :note="
      access.granted.value
        ? '自選、釘選、詳情頁或提醒有美股時，才向 Nasdaq 查最後成交價；要取消，到 Chrome 的擴充功能管理頁移除 tickside 對 api.nasdaq.com 的存取權'
        : '自選、釘選、詳情頁或提醒有美股時，才向 Nasdaq 查最後成交價；按下後 Chrome 的視窗會寫「讀取以及變更你在 api.nasdaq.com 的資料」'
    "
    :class="!access.known.value && 'invisible'"
  >
    <span
      v-if="access.granted.value"
      class="flex shrink-0 items-center gap-1 text-muted-foreground"
    >
      <Check class="size-3.5" aria-hidden="true" />已允許
    </span>
    <Button v-else variant="outline" size="sm" @click="allow">允許</Button>
    <template #under>
      <p aria-live="polite" class="text-2xs">
        <template v-if="declined && !access.granted.value">沒有取得授權。想看時再按一次。</template>
      </p>
    </template>
  </SettingRow>
</template>
