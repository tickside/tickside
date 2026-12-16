// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import { exportBackup } from '@/platform/user-data/backup'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '@/platform/user-data/settings-storage'
import { dismissToast } from '@/ui/toast/toast'

import BackupSection from './BackupSection.vue'

let wrapper: VueWrapper

/** Picks a file made while the theme was dark, then turns the theme light again. */
async function pickDarkBackup() {
  await saveSettings({ ...DEFAULT_SETTINGS, theme: 'dark' }, DEFAULT_SETTINGS)
  const text = JSON.stringify(await exportBackup('1.0.0'))
  await saveSettings(
    { ...DEFAULT_SETTINGS, theme: 'light' },
    { ...DEFAULT_SETTINGS, theme: 'dark' },
  )
  const input = wrapper.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', {
    value: [new File([text], 'backup.json', { type: 'application/json' })],
    configurable: true,
  })
  await input.trigger('change')
  // File.text() resolves on a later turn.
  for (let i = 0; i < 5; i++) {
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

const question = () => wrapper.find('[role="group"]')
const button = (name: string) => wrapper.findAll('button').find((b) => b.text() === name)!

beforeEach(() => {
  fakeBrowser.reset()
  wrapper = mount(BackupSection, { attachTo: document.body })
})

afterEach(() => {
  wrapper.unmount()
  dismissToast()
  document.body.innerHTML = ''
})

it('asks before replacing, with the cost spelled out and focus on 取消', async () => {
  await pickDarkBackup()
  expect(question().text()).toContain('取代目前的設定、自選、提醒與帳務紀錄')
  expect(question().text()).toContain('無法復原')
  expect(document.activeElement?.textContent?.trim()).toBe('取消')
  expect((await loadSettings()).theme).toBe('light')
})

it('Esc leaves everything as it was and puts focus back on 匯入', async () => {
  await pickDarkBackup()
  await question().trigger('keydown', { key: 'Escape' })
  await flushPromises()
  expect(question().exists()).toBe(false)
  expect(document.activeElement?.textContent?.trim()).toBe('匯入')
  expect((await loadSettings()).theme).toBe('light')
})

it('取代 restores the backup', async () => {
  await pickDarkBackup()
  await button('取代').trigger('click')
  await flushPromises()
  expect((await loadSettings()).theme).toBe('dark')
  expect(question().exists()).toBe(false)
})
