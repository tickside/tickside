<script setup lang="ts" generic="T extends string | number">
import { Check, ChevronDown, ChevronUp } from '@lucide/vue'
import {
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectLabel,
  SelectPortal,
  SelectRoot,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectTrigger,
  SelectValue,
  SelectViewport,
} from 'reka-ui'
import { computed, useId } from 'vue'

import { cn } from '../cn'

import { selectTrigger } from './variants'

export interface SelectOption<V> {
  value: V
  label: string
  /** Beside it in the open list only, e.g. how many there are. */
  detail?: string
}
export interface SelectOptionGroup<V> {
  /** Shown above the group's options; omit for a flat list. */
  label?: string
  options: readonly SelectOption<V>[]
}

/**
 * A form select in the app's field style (sunken, 32 px; `look` for the smaller ones): a reka
 * listbox, so the open list is a floating layer like the menus and has typeahead and keyboard
 * selection.
 */
const model = defineModel<T>({ required: true })
const props = defineProps<{
  groups: readonly SelectOptionGroup<T>[]
  /** Accessible name of the trigger. */
  label: string
  /** A line after the options, e.g. why some are not offered. */
  note?: string
  look?: 'field' | 'tool'
  class?: string
}>()
const noteId = useId()
// By itself reka shows the text the option had when it was first seen, and a label can change
// under the same value (a count in it).
const chosen = computed(
  () =>
    props.groups.flatMap(({ options }) => options).find((one) => one.value === model.value)?.label,
)
</script>

<template>
  <SelectRoot v-model="model">
    <SelectTrigger
      :aria-label="label"
      :aria-describedby="note ? noteId : undefined"
      :class="cn(selectTrigger({ look }), $props.class)"
    >
      <span class="min-w-0 flex-1 truncate"><SelectValue>{{ chosen }}</SelectValue></span>
      <ChevronDown class="size-3.5 shrink-0 text-subtle-foreground" />
      <span v-if="note" :id="noteId" class="sr-only">{{ note }}</span>
    </SelectTrigger>
    <SelectPortal>
      <SelectContent
        position="popper"
        :side-offset="4"
        :collision-padding="8"
        class="z-20 max-h-(--reka-select-content-available-height) min-w-(--reka-select-trigger-width) overflow-hidden rounded-lg border bg-surface-raised text-sm shadow-lg"
      >
        <SelectScrollUpButton class="flex h-5 items-center justify-center text-subtle-foreground">
          <ChevronUp class="size-3.5" />
        </SelectScrollUpButton>
        <SelectViewport class="p-1">
          <SelectGroup v-for="(group, index) in groups" :key="group.label ?? index">
            <SelectLabel
              v-if="group.label"
              :class="
                cn('px-2 pb-0.5 text-2xs text-subtle-foreground', index > 0 ? 'pt-2' : 'pt-1')
              "
            >
              {{ group.label }}
            </SelectLabel>
            <SelectItem
              v-for="option in group.options"
              :key="option.value"
              :value="option.value"
              class="relative flex h-7 cursor-pointer items-center rounded-md pr-2 pl-7 outline-none select-none data-highlighted:bg-accent-raised data-[state=checked]:font-medium"
            >
              <SelectItemIndicator class="absolute left-2">
                <Check class="size-3.5" />
              </SelectItemIndicator>
              <SelectItemText
                >{{ option.label
                }}<span
                  v-if="option.detail"
                  class="ml-2 text-xs font-normal text-muted-foreground"
                  >{{ option.detail }}</span
                ></SelectItemText
              >
            </SelectItem>
          </SelectGroup>
        </SelectViewport>
        <SelectScrollDownButton class="flex h-5 items-center justify-center text-subtle-foreground">
          <ChevronDown class="size-3.5" />
        </SelectScrollDownButton>
        <!-- Pinned below the list rather than in it: not an option, and seen without scrolling.
             Screen readers get it from the trigger's description instead. -->
        <p
          v-if="note"
          aria-hidden="true"
          class="max-w-64 border-t px-3 py-1.5 text-2xs text-subtle-foreground"
        >
          {{ note }}
        </p>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>
