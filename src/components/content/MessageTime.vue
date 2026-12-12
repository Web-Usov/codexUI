<template>
  <time class="message-time" :datetime="instant.toISOString()" :title="tooltip">
    {{ source ? '≈ ' : '' }}{{ formatters.short.format(instant) }}
  </time>
</template>

<script lang="ts">
const formats = new Map<string, { short: Intl.DateTimeFormat; long: Intl.DateTimeFormat }>()
function forLocale(locale: string) {
  let pair = formats.get(locale)
  if (!pair) {
    pair = {
      short: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
      long: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'long', hourCycle: 'h23' }),
    }
    formats.set(locale, pair)
  }
  return pair
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { useUiLanguage } from '../../composables/useUiLanguage'
import type { UiMessage } from '../../types/codex'

const props = defineProps<{ ms: number; source?: UiMessage['timeSource'] }>()
const { t, uiLanguage } = useUiLanguage()
const formatters = computed(() => forLocale(uiLanguage.value))
const instant = computed(() => new Date(props.ms))
const tooltip = computed(() => {
  const full = formatters.value.long.format(instant.value)
  if (!props.source) return full
  return t(props.source === 'turnStart' ? 'Turn started' : 'Turn completed') + ' · ' + full
})
</script>

<style scoped>
@reference "tailwindcss";

.message-time {
  @apply whitespace-nowrap text-[11px] leading-4 tabular-nums text-slate-500;
}
</style>
