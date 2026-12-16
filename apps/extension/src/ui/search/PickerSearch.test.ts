// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import type { DirectoryEntry } from '@tickside/core/domain/directory'

import PickerSearch from './PickerSearch.vue'

const TSMC: DirectoryEntry = { id: 'tse:2330', code: '2330', name: '台積電' }
const HONHAI: DirectoryEntry = { id: 'tse:2317', code: '2317', name: '鴻海' }
const MEDIATEK: DirectoryEntry = { id: 'tse:2454', code: '2454', name: '聯發科' }

const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

/** A caller as the forms use it: the term bound, results shown once something is typed. */
function mountPicker(
  results = ref<DirectoryEntry[]>([TSMC, HONHAI, MEDIATEK]),
  status = ref<string | null>(null),
) {
  const term = ref('')
  const picked: string[] = []
  const escaped: KeyboardEvent[] = []
  const Host = defineComponent(
    () => () =>
      h(PickerSearch, {
        modelValue: term.value,
        'onUpdate:modelValue': (value: string) => (term.value = value),
        results: term.value ? results.value : [],
        status: status.value,
        label: '選擇商品',
        placeholder: '',
        onPick: (id: string) => picked.push(id),
        onEscape: (event: KeyboardEvent) => escaped.push(event),
      }),
  )
  const wrapper = mount(Host, { attachTo: document.body })
  const input = wrapper.find('input')
  input.element.focus()
  return { wrapper, input, term, picked, escaped, results }
}

const highlighted = () => document.querySelector('[data-highlighted]')?.textContent

afterEach(() => {
  document.body.innerHTML = ''
})

it('picks the first result on Enter, as the box did before it had arrow keys', async () => {
  const { input, picked } = mountPicker()
  await input.setValue('2')
  await settle()
  expect(highlighted()).toContain('2330')
  await input.trigger('keydown', { key: 'Enter' })
  await settle()
  expect(picked).toEqual(['tse:2330'])
})

it('moves the highlight with the arrow keys and picks the highlighted row', async () => {
  const { input, picked } = mountPicker()
  await input.setValue('2')
  await settle()
  await input.trigger('keydown', { key: 'ArrowDown' })
  await input.trigger('keydown', { key: 'ArrowDown' })
  await settle()
  expect(highlighted()).toContain('2454')
  await input.trigger('keydown', { key: 'ArrowUp' })
  await settle()
  expect(highlighted()).toContain('2317')
  await input.trigger('keydown', { key: 'Enter' })
  await settle()
  expect(picked).toEqual(['tse:2317'])
})

it('keeps Enter on the first row when the results change under the box', async () => {
  const results = ref<DirectoryEntry[]>([HONHAI])
  const { input, picked } = mountPicker(results)
  await input.setValue('2')
  await settle()
  results.value = [TSMC, HONHAI]
  await settle()
  expect(highlighted()).toContain('2330')
  await input.trigger('keydown', { key: 'Enter' })
  await settle()
  expect(picked).toEqual(['tse:2330'])
})

it('clears the box on Esc, and leaves the next Esc to the caller', async () => {
  const { input, term, escaped } = mountPicker()
  await input.setValue('2')
  await settle()
  await input.trigger('keydown', { key: 'Escape' })
  await settle()
  expect(term.value).toBe('')
  expect(escaped).toHaveLength(0)
  expect(document.querySelector('[role="option"]')).toBeNull()
  await input.trigger('keydown', { key: 'Escape' })
  expect(escaped).toHaveLength(1)
})

it('floats the results outside the form, so the fields below it do not move', async () => {
  const { wrapper, input } = mountPicker()
  await input.setValue('2')
  await settle()
  expect(document.querySelectorAll('[role="option"]')).toHaveLength(3)
  expect(wrapper.element.querySelector('[role="option"]')).toBeNull()
})

it('closes the list when the box loses focus and opens it again on focus', async () => {
  const { input } = mountPicker()
  await input.setValue('2')
  await settle()
  input.element.blur()
  await settle()
  expect(document.querySelector('[role="option"]')).toBeNull()
  input.element.focus()
  await settle()
  expect(document.querySelectorAll('[role="option"]')).toHaveLength(3)
})

it('shows the status line in the list when nothing matches', async () => {
  const { input } = mountPicker(ref([]), ref('找不到「9999」'))
  await input.setValue('9999')
  await settle()
  expect(document.querySelector('[role="status"]')?.textContent).toContain('找不到「9999」')
})
