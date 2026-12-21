import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { aliasesFor } from '@/domain/work-alias'
import { DEFAULT_SETTINGS, useSettings } from '@/stores/settings'

/**
 * Whether work mode hides names (settings.workMode with workAlias), and the made-up name of each
 * of `ids` (domain/work-alias.ts). `nameOf` gives the alias while names are hidden, else `name`.
 */
export function useWorkAlias(ids: MaybeRefOrGetter<readonly InstrumentId[]>) {
  const settings = useSettings()
  const hiding = computed(() => {
    const { workMode, workAlias } = settings.settings.value ?? DEFAULT_SETTINGS
    return workMode && workAlias
  })
  const aliases = computed(() => aliasesFor(toValue(ids)))
  return {
    hiding,
    aliasOf: (id: InstrumentId) => aliases.value.get(id) ?? aliasesFor([id]).get(id)!,
    nameOf: (id: InstrumentId, name: string) =>
      hiding.value ? (aliases.value.get(id) ?? aliasesFor([id]).get(id)!) : name,
  }
}
