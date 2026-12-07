import { onScopeDispose, ref } from 'vue'

/**
 * Hover intent for sibling submenus (reka-ui `DropdownMenuSub`, controlled with `isOpen`/`setOpen`
 * and the trigger's `pointerenter`/`pointerleave`).
 *
 * reka ignores pointer moves inside the "grace area" between an open submenu and its trigger, so a
 * pointer heading towards the open submenu can cross other items. With a tall submenu that area
 * covers the neighbouring triggers: moving from one submenu trigger to the next and stopping there
 * leaves the first submenu open, the second never highlighted, and nothing happens until the
 * pointer moves again. Resting on a trigger for `delay` ms opens its submenu regardless; passing
 * over it on the way to the other submenu takes less than that and changes nothing.
 */
const focusable = (target: EventTarget | null): target is EventTarget & { focus: () => void } =>
  target !== null && 'focus' in target && typeof target.focus === 'function'

export function useSubmenuIntent<K extends string>(delay = 150) {
  const open = ref<K | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = () => clearTimeout(timer)
  onScopeDispose(cancel)

  return {
    isOpen: (key: K) => open.value === key,
    setOpen(key: K, value: boolean) {
      if (value) open.value = key
      else if (open.value === key) open.value = null
    },
    enter(key: K, event: Pick<PointerEvent, 'pointerType' | 'currentTarget'>) {
      const trigger = event.currentTarget
      if (event.pointerType !== 'mouse' || !focusable(trigger)) return
      cancel()
      timer = setTimeout(() => {
        if (open.value === key) return
        // Focus first: it highlights the trigger and closes the other submenu (focus outside).
        trigger.focus()
        open.value = key
      }, delay)
    },
    leave: cancel,
  }
}
