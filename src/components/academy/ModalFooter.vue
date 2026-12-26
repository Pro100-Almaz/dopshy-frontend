<script setup lang="ts">
/** Общая ошибка и пара «Отмена / действие» внизу формы. */
import { LoaderCircle } from 'lucide-vue-next'

import { buttonDanger, buttonPrimary, buttonSecondary, buttonSize } from './ui'

defineProps<{
  submitLabel: string
  saving?: boolean
  disabled?: boolean
  danger?: boolean
  error?: string
}>()
defineEmits<{ cancel: [] }>()
</script>

<template>
  <p v-if="error" class="mt-4 text-theme-sm text-error-700 dark:text-error-400" role="alert">
    {{ error }}
  </p>
  <div class="mt-6 flex flex-wrap justify-end gap-2">
    <slot />
    <button
      type="button"
      :class="[buttonSecondary, buttonSize.md]"
      :disabled="saving"
      @click="$emit('cancel')"
    >
      Отмена
    </button>
    <button
      type="submit"
      :class="[danger ? buttonDanger : buttonPrimary, buttonSize.md]"
      :disabled="saving || disabled"
    >
      <LoaderCircle
        v-if="saving"
        class="h-4 w-4 animate-spin motion-reduce:animate-none"
        aria-hidden="true"
      />
      {{ submitLabel }}
    </button>
  </div>
</template>
