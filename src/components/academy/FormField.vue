<script setup lang="ts">
/** Подпись, отметка обязательности и ошибка прямо под полем. */
import { label as labelClass } from './ui'

defineProps<{ id: string; label: string; required?: boolean; error?: string; hint?: string }>()
</script>

<template>
  <div>
    <label :class="labelClass" :for="id">
      {{ label }}<span v-if="required" class="text-error-600 dark:text-error-400" title="Обязательное поле"> *</span>
    </label>
    <slot />
    <p v-if="error" class="mt-1 text-theme-xs text-error-700 dark:text-error-400" role="alert">
      {{ error }}
    </p>
    <p v-else-if="hint" class="mt-1 text-theme-xs text-gray-600 dark:text-gray-400">{{ hint }}</p>
  </div>
</template>
