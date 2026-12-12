<template>
  <span v-if="index >= 0" class="message-versions">
    <button type="button" :disabled="index === 0" :aria-label="t('Previous version')" @click="emit('open', threads[index - 1])">‹</button>
    {{ index + 1 }} / {{ threads.length }}
    <button type="button" :disabled="index === threads.length - 1" :aria-label="t('Next version')" @click="emit('open', threads[index + 1])">›</button>
  </span>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { t } from '../../composables/useUiLanguage'
const props = defineProps<{ threads: string[]; active: string }>()
const emit = defineEmits<{ open: [threadId: string] }>()
const index = computed(() => props.threads.indexOf(props.active))
</script>
<style scoped>
@reference "tailwindcss";
.message-versions { @apply inline-flex items-center gap-1 text-xs tabular-nums; }
.message-versions button { @apply grid place-items-center w-7 h-7 rounded-full text-xl leading-none hover:bg-slate-400/20 disabled:opacity-30; }
</style>
