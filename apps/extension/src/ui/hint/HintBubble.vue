<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue'

import { placeBubble, type Placement } from './placement'

/**
 * A bubble pointing at the element marked `data-onboarding="<anchor>"` (ADR 0023). Not modal:
 * the page stays usable and focus stays where it is. It follows the target as the page scrolls
 * or resizes, hides while the target is off the page, and reports `missing` once the target has
 * been absent for a while (never showed up, or went away, as an emptied pinned strip does).
 */
const props = withDefaults(
  defineProps<{
    anchor: string
    /** A press anywhere else closes it (a hint); off for the tour, which has its own buttons. */
    dismissOnOutside?: boolean
  }>(),
  { dismissOnOutside: true },
)
const emit = defineEmits<{ dismiss: []; missing: [] }>()

/** How long a target may be absent (lazy chunks, stored settings) before it counts as missing. */
const FIND_TIMEOUT_MS = 2000
/** Re-placing poll: catches the target moving without a resize or scroll (a tab switch, a page pushed). */
const POLL_MS = 200

const bubble = useTemplateRef<HTMLElement>('bubble')
const placement = shallowRef<Placement | null>(null)
let target: HTMLElement | null = null
let lastFound = 0
let reported = false
let frame = 0
let poll: ReturnType<typeof setInterval> | undefined

const find = () =>
  document.querySelector<HTMLElement>(`[data-onboarding="${CSS.escape(props.anchor)}"]`)

function layout() {
  frame = 0
  if (!target?.isConnected) target = find()
  const el = bubble.value
  const rect = target?.getBoundingClientRect()
  // A display:none target (v-show) has an empty box: hide with it.
  if (!el || !rect || (rect.width === 0 && rect.height === 0)) {
    placement.value = null
    if (!reported && Date.now() - lastFound > FIND_TIMEOUT_MS) {
      reported = true
      emit('missing')
    }
    return
  }
  lastFound = Date.now()
  placement.value = placeBubble(
    { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
    { width: el.offsetWidth, height: el.offsetHeight },
    { width: window.innerWidth, height: window.innerHeight },
  )
}
const schedule = () => {
  if (frame === 0) frame = requestAnimationFrame(layout)
}

function onPointerDown(event: PointerEvent) {
  if (!props.dismissOnOutside) return
  if (bubble.value?.contains(event.target as Node)) return
  emit('dismiss')
}
// Esc goes to whatever else wants it first: an open menu or results list (reka's layers), a
// text field (which it leaves). Only an Esc nobody took closes the bubble, and it then does not
// navigate back: this runs on the window's bubble phase ahead of the page's own Esc
// (`app/navigation.ts`), and preventDefault also keeps Chrome from closing the popup.
let layerOpen = false
const onKeyDownCapture = (event: KeyboardEvent) => {
  if (event.key === 'Escape')
    layerOpen = document.querySelector('[data-dismissable-layer]') !== null
}
function onKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || layerOpen || !placement.value) return
  const field = event.target
  if (
    field instanceof HTMLInputElement ||
    field instanceof HTMLTextAreaElement ||
    (field instanceof HTMLElement && field.isContentEditable)
  )
    return
  event.preventDefault()
  emit('dismiss')
}

onMounted(() => {
  lastFound = Date.now()
  schedule()
  poll = setInterval(schedule, POLL_MS)
  window.addEventListener('resize', schedule)
  window.addEventListener('scroll', schedule, true)
  window.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('keydown', onKeyDownCapture, true)
  window.addEventListener('keydown', onKeyDown)
})
onBeforeUnmount(() => {
  clearInterval(poll)
  cancelAnimationFrame(frame)
  window.removeEventListener('resize', schedule)
  window.removeEventListener('scroll', schedule, true)
  window.removeEventListener('pointerdown', onPointerDown, true)
  window.removeEventListener('keydown', onKeyDownCapture, true)
  window.removeEventListener('keydown', onKeyDown)
})
</script>

<template>
  <Teleport to="body">
    <!-- Measured while hidden, then shown in place; no entrance animation (DESIGN.md). -->
    <div
      ref="bubble"
      role="dialog"
      aria-label="提示"
      class="fixed z-40 w-60 rounded-lg border bg-surface-raised p-3 text-xs text-foreground shadow-lg"
      :class="placement ? 'visible' : 'invisible'"
      :style="{ left: `${placement?.left ?? 0}px`, top: `${placement?.top ?? 0}px` }"
    >
      <span
        v-if="placement"
        aria-hidden="true"
        class="absolute size-2.5 rotate-45 border-border bg-surface-raised"
        :class="
          placement.side === 'below'
            ? '-top-[5.5px] border-t border-l'
            : '-bottom-[5.5px] border-r border-b'
        "
        :style="{ left: `${placement.arrowX - 5}px` }"
      />
      <div aria-live="polite">
        <slot />
      </div>
      <div v-if="$slots.actions" class="mt-2.5 flex items-center justify-end gap-1">
        <slot name="actions" />
      </div>
    </div>
  </Teleport>
</template>
