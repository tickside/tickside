import { mountApp } from '@/app/mount'
import { claimEntrySurface } from '@/platform/entry-surface'

void mountApp('sidepanel')
// The side panel claims the toolbar icon itself: the popup that opened it is closed by Chrome as
// soon as it loses focus, before it could (ADR 0024).
void claimEntrySurface('sidepanel')
