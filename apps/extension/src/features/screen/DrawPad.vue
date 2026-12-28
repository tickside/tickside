<script setup lang="ts">
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { computed, nextTick, ref, shallowRef, useTemplateRef } from 'vue'

import type { Bars } from '@tickside/core/compute/patterns/bars'
import type { Drawing } from '@tickside/core/compute/patterns/outline'

import { addPoint, fromStroke, heightAt, movePoint, removePoint } from './drawing'
import MiniChart from './MiniChart.vue'

/**
 * The line looked for, on a pad whose right edge is today: draw across it for a new one, or drag
 * a turning point; a press on the line adds one. By keyboard each point is a tab stop: arrows
 * move it, Enter adds one after it, Delete takes it out. `live` follows the pointer, `commit`
 * is the line once let go.
 */
const props = defineProps<{
  points: Drawing
  /** The ready-made pattern gone by instead, drawn dashed behind. */
  ghost?: Drawing | null
  /** The stock the line was taken from, its last bars behind the line. */
  bars?: Bars | null
  /** Of those, the first the line is of. */
  from?: number
}>()
const emit = defineEmits<{ live: [points: Drawing | null]; commit: [points: Drawing] }>()

// The popup is 560 px high: with a full pad no result would show under it.
const short = useMediaQuery('(max-height: 640px)')
const height = computed(() => (short.value ? 96 : 152))
const MARGIN = 14
/** How close (px) counts as taking hold of a point, or pressing the line. */
const REACH = 14

const pad = useTemplateRef<SVGSVGElement>('pad')
const { width: measured } = useElementSize(pad)
const width = computed(() => measured.value || 356)

const held = shallowRef<{ index: number; points: Drawing } | null>(null)
const stroke = shallowRef<Drawing | null>(null)
/** The last stroke was a slip or too flat: said until the next. */
const refused = ref(false)

const shown = computed(() => stroke.value ?? held.value?.points ?? props.points)
const x = (value: number) => MARGIN + value * (width.value - 2 * MARGIN)
const y = (value: number) => height.value - MARGIN - value * (height.value - 2 * MARGIN)
const path = (points: Drawing) =>
  points.map(([a, b]) => `${x(a).toFixed(1)},${y(b).toFixed(1)}`).join(' ')

const unit = (value: number) => Math.min(1, Math.max(0, value))
function at(event: PointerEvent): Drawing[number] {
  const box = pad.value!.getBoundingClientRect()
  return [
    unit((event.clientX - box.left - MARGIN) / (width.value - 2 * MARGIN)),
    unit(1 - (event.clientY - box.top - MARGIN) / (height.value - 2 * MARGIN)),
  ]
}
const near = (points: Drawing, [a, b]: Drawing[number]) => {
  const away = points.map(([c, d]) => Math.hypot(x(c) - x(a), y(d) - y(b)))
  const best = away.indexOf(Math.min(...away))
  return away[best]! < REACH ? best : -1
}

function onDown(event: PointerEvent) {
  if (event.button !== 0) return
  pad.value?.setPointerCapture(event.pointerId)
  refused.value = false
  const point = at(event)
  const index = near(props.points, point)
  if (index >= 0) held.value = { index, points: props.points }
  else stroke.value = [point]
}
function onMove(event: PointerEvent) {
  const point = at(event)
  if (held.value) {
    const { index, points } = held.value
    // An end only goes up and down: pulled across, it was the start of a new line.
    const own = props.points[index]!
    if ((own[0] === 0 || own[0] === 1) && Math.abs(x(point[0]) - x(own[0])) > 2 * REACH) {
      held.value = null
      stroke.value = [own, point]
      return
    }
    held.value = { index, points: movePoint(points, index, point) }
    emit('live', held.value.points)
  } else if (stroke.value) {
    stroke.value = [...stroke.value, point]
    const line = fromStroke(stroke.value)
    if (line) emit('live', line)
  }
}
function onUp() {
  const [moved, drawn] = [held.value, stroke.value]
  held.value = null
  stroke.value = null
  if (moved) {
    if (moved.points !== props.points) emit('commit', moved.points)
    else emit('live', null)
    return
  }
  if (!drawn) return
  const line = fromStroke(drawn)
  if (line) return emit('commit', line)
  emit('live', null)
  // Hardly moved: a press, which on the line means a point there.
  const [first, last] = [drawn[0]!, drawn.at(-1)!]
  const pressed = Math.hypot(x(first[0]) - x(last[0]), y(first[1]) - y(last[1])) < 4
  const level = heightAt(props.points, first[0])
  if (pressed && level !== null && Math.abs(y(level) - y(first[1])) < REACH) {
    const added = addPoint(props.points, first)
    if (added !== props.points) emit('commit', added)
  } else refused.value = !pressed
}
function onCancel() {
  held.value = null
  stroke.value = null
  emit('live', null)
}

const STEP = 0.04
const focusPoint = (index: number) =>
  nextTick(() => pad.value?.querySelectorAll<SVGElement>('[role=slider]')[index]?.focus())
function onKey(event: KeyboardEvent, index: number) {
  if (event.altKey || event.metaKey || event.ctrlKey) return
  const { points } = props
  const [a, b] = points[index]!
  const step = event.shiftKey ? STEP / 4 : STEP
  let next: Drawing | null = null
  let focus = index
  if (event.key === 'ArrowUp') next = movePoint(points, index, [a, b + step])
  else if (event.key === 'ArrowDown') next = movePoint(points, index, [a, b - step])
  else if (event.key === 'ArrowLeft') next = movePoint(points, index, [a - step, b])
  else if (event.key === 'ArrowRight') next = movePoint(points, index, [a + step, b])
  else if (event.key === 'Delete' || event.key === 'Backspace') {
    next = removePoint(points, index)
    focus = Math.min(index, next.length - 1)
  } else if (event.key === 'Enter' || event.key === '+') {
    // After the last there is only today: before it, then.
    const [from, to] = [points[index], points[index + 1]] as const
    const [left, right] = to ? [from!, to] : [points[index - 1]!, from!]
    next = addPoint(points, [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2])
    if (next !== points && to) focus = index + 1
  } else return
  event.preventDefault()
  if (next === points) return
  emit('commit', next)
  void focusPoint(focus)
}
const describe = ([a, b]: Drawing[number]) =>
  `高度 ${Math.round(b * 100)}，${a === 1 ? '今天' : `從左邊算起 ${Math.round(a * 100)}%`}`
</script>

<template>
  <div
    class="relative overflow-hidden rounded-md border border-transparent bg-surface-sunken"
    :style="{ height: `${height + 2}px` }"
  >
    <div v-if="bars && !stroke" class="absolute inset-0 opacity-40">
      <MiniChart :bars="bars" :from="from" :inset="MARGIN" />
    </div>
    <svg
      ref="pad"
      class="absolute inset-0 h-full w-full cursor-crosshair touch-none select-none"
      role="group"
      aria-label="畫型態：左邊是以前，右邊是今天"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onCancel"
    >
      <path
        :d="`M0 ${height / 2}H${width}M${width / 4} 0V${height}M${width / 2} 0V${height}M${(width * 3) / 4} 0V${height}`"
        class="stroke-border"
        aria-hidden="true"
      />
      <polyline
        v-if="ghost && !stroke"
        :points="path(ghost)"
        fill="none"
        class="stroke-muted-foreground"
        stroke-width="1.5"
        stroke-dasharray="4 4"
        aria-hidden="true"
      />
      <polyline
        :points="path(shown)"
        fill="none"
        class="stroke-series-2"
        stroke-width="2.5"
        stroke-linejoin="round"
        stroke-linecap="round"
        aria-hidden="true"
      />
      <template v-if="!stroke">
        <g
          v-for="(point, index) in shown"
          :key="index"
          tabindex="0"
          role="slider"
          :aria-label="`第 ${index + 1} 個轉折點`"
          aria-orientation="vertical"
          :aria-valuenow="Math.round(point[1] * 100)"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuetext="describe(point)"
          aria-description="方向鍵移動，Enter 加一點，Delete 拿掉"
          class="group cursor-grab outline-none"
          :class="held?.index === index && 'cursor-grabbing'"
          @keydown="onKey($event, index)"
        >
          <circle :cx="x(point[0])" :cy="y(point[1])" :r="REACH" fill="transparent" />
          <circle
            :cx="x(point[0])"
            :cy="y(point[1])"
            r="8"
            fill="none"
            class="stroke-ring opacity-0 group-focus-visible:opacity-100"
            stroke-width="2"
          />
          <circle
            :cx="x(point[0])"
            :cy="y(point[1])"
            r="4.5"
            class="fill-background stroke-series-2"
            stroke-width="2"
          />
        </g>
      </template>
      <text
        :x="width - 6"
        :y="height - 5"
        text-anchor="end"
        class="pointer-events-none fill-subtle-foreground text-2xs"
      >
        今天
      </text>
      <text
        v-if="shown.length === 0"
        :x="width / 2"
        :y="height / 2 - 8"
        text-anchor="middle"
        class="pointer-events-none fill-muted-foreground text-xs"
      >
        在這裡由左往右畫出你要的走勢
      </text>
    </svg>
    <p
      v-if="refused"
      class="pointer-events-none absolute top-1 left-3 text-2xs text-muted-foreground"
      role="status"
    >
      線太短或太平，比不出來，再畫一次
    </p>
  </div>
</template>
