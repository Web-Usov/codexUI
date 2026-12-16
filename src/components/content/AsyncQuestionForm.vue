<template>
  <form class="async-question-form" @submit.prevent="send" @keydown.stop>
    <div class="async-question-scroll">
      <fieldset v-for="(question, index) in questions" :key="index" :disabled="sending">
        <legend>{{ question.title }}</legend>
        <button
          v-for="(option, optionIndex) in question.options"
          :key="optionIndex"
          type="button"
          class="async-question-choice"
          :aria-pressed="selected[index] === option"
          @click="selected[index] = option; custom[index] = ''"
        >
          <span aria-hidden="true">{{ optionIndex + 1 }}</span>
          {{ option }}
        </button>
        <input
          v-model="custom[index]"
          :aria-label="t('Other answer')"
          :placeholder="t('Other answer')"
          @input="selected[index] = ''"
        />
      </fieldset>
    </div>
    <footer>
      <span>{{ t('Codex is still working') }}</span>
      <button type="submit" :disabled="!ready || sending">{{ t('Send') }}</button>
    </footer>
  </form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useUiLanguage } from '../../composables/useUiLanguage'
import type { UiServerRequest, UiServerRequestReply } from '../../types/codex'

const props = defineProps<{
  request: UiServerRequest
  respond: (reply: UiServerRequestReply) => Promise<boolean>
}>()
const { t } = useUiLanguage()
const questions = computed(() => (props.request.params as { questions: Array<{ title: string; options: string[] }> }).questions)
const selected = ref<string[]>([])
const custom = ref<string[]>([])
const sending = ref(false)
const answers = computed(() => questions.value.map((_, i) => custom.value[i]?.trim() || selected.value[i] || ''))
const ready = computed(() => answers.value.length > 0 && answers.value.every(Boolean))

async function send(): Promise<void> {
  if (!ready.value || sending.value) return
  sending.value = true
  try {
    await props.respond({ id: props.request.id, result: { answers: answers.value } })
  } finally {
    sending.value = false
  }
}
</script>

<style scoped>
.async-question-form {
  --surface: #fff;
  --ink: #18181b;
  --muted: #52525b;
  --line: #dedee4;
  --accent: #1859ad;
  --tint: #eff6ff;
  display: flex;
  flex-direction: column;
  width: min(var(--chat-column-max, 45rem), 100%);
  max-height: 43dvh;
  margin: 0 auto 0.5rem;
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--line);
  border-radius: 1.25rem;
  overflow: hidden;
  font-size: .9rem;
}

.async-question-scroll { overflow: auto; overscroll-behavior: contain; padding: .85rem 1rem .5rem; }
fieldset { min-width: 0; border: 0; margin: 0; padding: 0; }
fieldset + fieldset { margin-top: 1rem; }
legend { font-weight: 600; line-height: 1.45; overflow-wrap: anywhere; }
.async-question-choice, input {
  display: flex;
  align-items: center;
  gap: .6rem;
  margin-top: .45rem;
  width: 100%;
  min-height: 2.65rem;
  border: 1px solid var(--line);
  border-radius: .8rem;
  text-align: left;
  background: transparent;
  padding: .5rem .75rem;
  overflow-wrap: anywhere;
}
input { font-size: 1rem; }
input::placeholder, .async-question-choice span, footer span { color: var(--muted); }
.async-question-choice[aria-pressed="true"], input:focus {
  color: var(--accent);
  background: var(--tint);
  border-color: var(--accent);
}
footer { flex: none; display: flex; align-items: center; justify-content: space-between; gap: .5rem; padding: .5rem 1rem .75rem; }
footer span { font-size: .8rem; }
footer button {
  min-height: 2.5rem;
  padding: .45rem 1rem;
  background: var(--ink);
  color: var(--surface);
  border-radius: 1.5rem;
  font-weight: 600;
}
button:disabled { opacity: .48; }
button:enabled { cursor: pointer; }
</style>
