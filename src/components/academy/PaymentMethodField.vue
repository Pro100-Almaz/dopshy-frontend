<script setup lang="ts">
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from '@/services/academySubscriptions'

defineProps<{ name: string; error?: string }>()
const model = defineModel<PaymentMethod | ''>({ required: true })
</script>

<template>
  <fieldset>
    <legend
      class="mb-1.5 text-theme-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-400"
    >
      Способ оплаты<span class="text-error-600 dark:text-error-400"> *</span>
    </legend>
    <div class="flex flex-wrap gap-x-5 gap-y-2">
      <label
        v-for="(label, value) in PAYMENT_METHOD_LABELS"
        :key="value"
        class="flex min-h-9 cursor-pointer items-center gap-2 text-theme-sm text-gray-800 dark:text-gray-200"
      >
        <input
          v-model="model"
          type="radio"
          :name="name"
          :value="value"
          class="h-4 w-4 border-gray-300 text-pitch-700 dark:text-pitch-400 focus:ring-pitch-500"
        />
        {{ label }}
      </label>
    </div>
    <p v-if="error" class="mt-1 text-theme-xs text-error-700 dark:text-error-400" role="alert">{{ error }}</p>
  </fieldset>
</template>
