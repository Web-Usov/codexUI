<template>
  <form class="message-editor" @submit.prevent="submit" @keydown.esc.stop="!busy && emit('cancel')">
    <textarea ref="input" v-model="text" :readonly="busy" :aria-label="t('Edit message')"
      rows="4" @keydown.ctrl.enter.prevent="submit" @keydown.meta.enter.prevent="submit" />
    <p v-if="error" role="alert">{{ error }}</p>
    <p>{{ t('The original chat will stay intact. Both versions use the same files.') }}</p>
    <div>
      <button type="button" :disabled="busy" @click="emit('cancel')">{{ t('Cancel') }}</button>
      <button type="submit" :disabled="busy || !text.trim()">{{ t(busy ? 'Creating version…' : 'Send as new version') }}</button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { t } from '../../composables/useUiLanguage'

const props = defineProps<{ initial: string; busy: boolean; error: string }>()
const emit = defineEmits<{ cancel: []; send: [text: string] }>()
const input = ref<HTMLTextAreaElement | null>(null)
const text = ref(props.initial)
function submit() {
  if (!props.busy && text.value.trim()) emit('send', text.value.trim())
}
onMounted(() => input.value?.focus())
</script>

<style scoped>
@reference "tailwindcss";
.message-editor {
  @apply flex flex-col gap-2 w-full text-sm;
}
textarea {
  @apply w-full resize-y rounded-xl border border-slate-400/60 bg-transparent p-3 text-base outline-none focus:border-blue-500;
  field-sizing: content;
  min-height: 6rem;
  max-height: 42vh;
}
p { @apply text-xs leading-5 opacity-80; }
p[role="alert"] { @apply text-red-500 opacity-100; }
div { @apply flex justify-end items-center flex-wrap gap-2; }
button { @apply rounded-full px-3 py-2 font-medium hover:bg-slate-400/15 disabled:opacity-50; }
button[type="submit"] { @apply bg-blue-600 text-white hover:bg-blue-700; }
</style>
