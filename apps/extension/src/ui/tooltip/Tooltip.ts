import { cloneVNode, Comment, defineComponent, isVNode, type VNode } from 'vue'

/** The text a node shows, as far as it can be told without rendering the components in it. */
function textOf(node: unknown): string {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(textOf).join('')
  return isVNode(node) && node.type !== Comment ? textOf(node.children) : ''
}

/**
 * The hint of the one element (or component) inside it, in place of the browser's `title`:
 *
 *     <Tooltip text="設定"><button aria-label="設定">…</button></Tooltip>
 *
 * It only marks that element, adding none of its own, and `TooltipHost` shows the panel for
 * whichever is pointed at: a list can have one in every cell for the cost of two attributes.
 * Of nested ones the innermost with a text is shown, as with `title`; without a `text` it is as
 * if it were not there. Line breaks in the text are kept.
 *
 * `v-if`, `v-for` and `key` go on the Tooltip. An icon button still needs its `aria-label`: the
 * hint is announced as a description, never as the name.
 */
export default defineComponent({
  name: 'AppTooltip',
  props: { text: { type: String, default: undefined } },
  setup(props, { slots }) {
    return () => {
      const child = (slots.default?.() as unknown[] | undefined)?.find(
        (node): node is VNode => isVNode(node) && node.type !== Comment,
      )
      if (!child || !props.text) return child
      const name: unknown = child.props?.['aria-label'] ?? textOf(child.children).trim()
      return cloneVNode(child, {
        'data-tooltip': props.text,
        // A name that says it already would be read twice.
        ...(name !== props.text && { 'aria-description': props.text }),
      })
    }
  },
})
