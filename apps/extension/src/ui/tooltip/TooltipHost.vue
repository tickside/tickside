<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue'

import { placeBubble } from '../hint/placement'
import { anchorBox, isRedundant } from './anchor'

/**
 * The one panel for every `Tooltip` of the page; mounted once, in `App.vue`. It opens after the
 * pointer rests on an element, or when the keyboard reaches an icon button (rows and labelled
 * buttons say enough, and a panel following the arrow keys would cover the next row). A press, a
 * key, scrolling or leaving closes it. It never takes the pointer or an Esc: what is under it
 * works as if it were not there.
 */

/** Resting time before it opens, as the browser's own. */
const OPEN_MS = 500
/** From one hint to the next, while one is open or just was. */
const NEXT_MS = 100
const WARM_MS = 300
/** Re-reads the target: its text changes with the quotes, and it may move or go away. */
const POLL_MS = 200
const GAP = 6

const panel = useTemplateRef<HTMLElement>('panel')
const text = shallowRef<string | null>(null)
const position = shallowRef<{ left: number; top: number } | null>(null)

let target: HTMLElement | null = null
let pointer: { x: number; y: number } | null = null
/** Pressed: silent until the pointer leaves it. */
let pressed: HTMLElement | null = null
let closedAt = -Infinity
let opening: ReturnType<typeof setTimeout> | undefined
let poll: ReturnType<typeof setInterval> | undefined

const hintOf = (node: EventTarget | null) =>
  node instanceof Element ? node.closest<HTMLElement>('[data-tooltip]') : null

function close() {
  clearTimeout(opening)
  clearInterval(poll)
  target = null
  if (text.value === null) return
  text.value = null
  position.value = null
  closedAt = performance.now()
}

function place() {
  if (!target || !panel.value) return
  const { left, top, width, height } = target.getBoundingClientRect()
  position.value = placeBubble(
    anchorBox({ left, top, width, height }, pointer),
    { width: panel.value.offsetWidth, height: panel.value.offsetHeight },
    { width: window.innerWidth, height: window.innerHeight },
    GAP,
  )
}

async function refresh() {
  const next = target?.isConnected ? target.dataset.tooltip : undefined
  if (!target || !next || target.getClientRects().length === 0 || isRedundant(target, next)) {
    return close()
  }
  text.value = next
  await nextTick()
  place()
}

function schedule(next: HTMLElement) {
  const warm = text.value !== null || performance.now() - closedAt < WARM_MS
  close()
  target = next
  opening = setTimeout(
    () => {
      void refresh()
      poll = setInterval(() => void refresh(), POLL_MS)
    },
    warm ? NEXT_MS : OPEN_MS,
  )
}

function onPointerOver(event: PointerEvent) {
  if (event.pointerType === 'touch') return
  const next = hintOf(event.target)
  if (pressed && next !== pressed) pressed = null
  if (next === target) return
  if (!next || next === pressed) return close()
  pointer = { x: event.clientX, y: event.clientY }
  schedule(next)
}
function onPointerMove(event: PointerEvent) {
  // Where it rests is where it opens; once open it stays put.
  if (target && pointer && text.value === null) pointer = { x: event.clientX, y: event.clientY }
}
function onPointerDown(event: PointerEvent) {
  pressed = hintOf(event.target)
  close()
}
function onFocusIn(event: FocusEvent) {
  const next = hintOf(event.target)
  if (!next || next !== event.target || !next.matches(':focus-visible')) return
  if (next.textContent?.trim()) return
  pointer = null
  schedule(next)
}
const onLeavePage = (event: PointerEvent) => {
  if (event.relatedTarget === null) close()
}

onMounted(() => {
  document.addEventListener('pointerover', onPointerOver)
  document.addEventListener('pointerout', onLeavePage)
  document.addEventListener('pointermove', onPointerMove, { passive: true })
  // Capture: some handlers stop these on their way up.
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('keydown', close, true)
  document.addEventListener('scroll', close, true)
  document.addEventListener('focusin', onFocusIn)
  document.addEventListener('focusout', close)
  window.addEventListener('blur', close)
})
onBeforeUnmount(() => {
  close()
  document.removeEventListener('pointerover', onPointerOver)
  document.removeEventListener('pointerout', onLeavePage)
  document.removeEventListener('pointermove', onPointerMove)
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('keydown', close, true)
  document.removeEventListener('scroll', close, true)
  document.removeEventListener('focusin', onFocusIn)
  document.removeEventListener('focusout', close)
  window.removeEventListener('blur', close)
})
</script>

<template>
  <Teleport to="body">
    <!-- Measured while hidden, then shown in place; no entrance animation (DESIGN.md). Hidden from
         assistive technology: the element itself carries the text as its description. -->
    <div
      v-if="text !== null"
      ref="panel"
      aria-hidden="true"
      data-tooltip-panel
      class="pointer-events-none fixed z-50 w-max max-w-64 rounded-md border bg-surface-raised px-2 py-1 text-2xs leading-4 break-words whitespace-pre-line text-foreground shadow-lg"
      :class="position ? 'visible' : 'invisible'"
      :style="{ left: `${position?.left ?? 0}px`, top: `${position?.top ?? 0}px` }"
    >
      {{ text }}
    </div>
  </Teleport>
</template>
