<script setup lang="ts">
import { nextTick, shallowRef, useTemplateRef } from 'vue'

import { extensionVersion } from '@/platform/extension-info'
import {
  BackupError,
  exportBackup,
  parseBackup,
  restoreBackup,
  summarizeBackup,
  type Backup,
} from '@/platform/user-data/backup'
import { Button } from '@/ui/button'
import InlineConfirm from '@/ui/confirm/InlineConfirm.vue'
import { toast } from '@/ui/toast/toast'

import SettingRow from './SettingRow.vue'

/**
 * Export and import of the user's own data (`platform/user-data/backup.ts`). Importing replaces
 * the settings, watchlists and alerts, so a picked file is summarized and confirmed first.
 */

const input = useTemplateRef<HTMLInputElement>('input')
const pending = shallowRef<Backup | null>(null)
const busy = shallowRef(false)

/** Local date and time: a backup made before 08:00 in Taipei is still today's. */
const pad = (n: number) => String(n).padStart(2, '0')
const localStamp = (iso: string) => {
  const d = new Date(iso)
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  }
}
const describeTime = (iso: string) => {
  const { date, time } = localStamp(iso)
  return `${date.replaceAll('-', '/')} ${time}`
}
/** A file chosen by mistake (a video, say) is not read into memory. */
const MAX_FILE_BYTES = 1_000_000

async function download() {
  try {
    const backup = await exportBackup(extensionVersion())
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
    )
    const { date, time } = localStamp(backup.exportedAt)
    const link = document.createElement('a')
    link.href = url
    link.download = `tickside-backup-${date}-${time.replace(':', '')}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    toast('匯出失敗', { tone: 'warning' })
  }
}

function pick() {
  input.value?.click()
}

async function read(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file) return
  if (file.size > MAX_FILE_BYTES) {
    toast('這不是 tickside 的備份檔', { tone: 'warning' })
    return
  }
  try {
    pending.value = parseBackup(await file.text())
  } catch (error) {
    toast(error instanceof BackupError ? error.message : '無法讀取這個檔案', { tone: 'warning' })
  }
}

function describe(backup: Backup) {
  const { settings, groups, alerts, holdings } = summarizeBackup(backup)
  return [
    settings ? '設定' : null,
    `${groups} 個自選群組`,
    `${alerts} 個提醒`,
    holdings > 0 ? `${holdings} 檔庫存` : null,
  ]
    .filter(Boolean)
    .join('、')
}

// Back on 匯入 when the question closes (InlineConfirm leaves focus to its caller).
const importButton = useTemplateRef<{ $el: HTMLElement }>('importButton')
async function close() {
  pending.value = null
  await nextTick()
  importButton.value?.$el.focus()
}

async function confirm() {
  if (!pending.value) return
  busy.value = true
  try {
    await restoreBackup(pending.value)
    void close()
    toast('已匯入備份')
  } catch (error) {
    toast(error instanceof BackupError ? error.message : '匯入失敗', { tone: 'warning' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <SettingRow
    name="資料備份"
    :note="
      pending
        ? undefined
        : '設定、自選、提醒與帳務紀錄存成一個檔案；換電腦、重新安裝或更新版本前先匯出，之後再匯入'
    "
  >
    <div v-if="!pending" class="flex shrink-0 gap-2">
      <Button variant="outline" size="sm" @click="download">匯出</Button>
      <Button ref="importButton" variant="outline" size="sm" @click="pick">匯入</Button>
      <input
        ref="input"
        type="file"
        accept="application/json,.json"
        class="hidden"
        aria-hidden="true"
        tabindex="-1"
        @change="read"
      />
    </div>
    <template #under>
      <InlineConfirm
        v-if="pending"
        class="mt-1"
        :message="`以 ${describeTime(pending.exportedAt)} 的備份（${describe(pending)}）取代目前的設定、自選、提醒與帳務紀錄？開啟同步的其他電腦也會一起換掉，無法復原。`"
        confirm-label="取代"
        :busy="busy"
        @confirm="confirm"
        @cancel="close"
      />
    </template>
  </SettingRow>
</template>
