// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import HelpTip from './HelpTip.vue'
import type { Help } from './types'

const help: Help = {
  title: '站上均線家數',
  answers: '看多數股票有沒有參與',
  readings: [
    { see: '指數漲，比例往下', means: '靠少數大型股撐著' },
    { see: '指數跌，比例沒掉', means: '主要是大型股在跌' },
  ],
  caution: '不能用來挑個股',
}

const settle = async () => {
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
}
const panel = () => document.querySelector<HTMLElement>('[role="dialog"]')
const mountTip = () => mount(HelpTip, { props: { help }, attachTo: document.body })

enableAutoUnmount(afterEach)

describe('HelpTip', () => {
  it('explains nothing until pressed, then shows the whole explanation, and closes on a second press', async () => {
    const wrapper = mountTip()
    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe('站上均線家數怎麼看')
    expect(panel()).toBeNull()

    await button.trigger('click')
    await settle()
    const text = panel()?.textContent ?? ''
    const parts = [help.answers, ...help.readings.flatMap((r) => [r.see, r.means]), help.caution]
    for (const part of parts) expect(text).toContain(part)
    const name = document.getElementById(panel()?.getAttribute('aria-labelledby') ?? '')
    expect(name?.getAttribute('aria-label')).toBe('站上均線家數怎麼看')

    await button.trigger('click')
    await settle()
    expect(panel()).toBeNull()
  })
})
