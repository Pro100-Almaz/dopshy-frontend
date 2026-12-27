<script setup lang="ts" generic="T extends string">
/** Переключатель разделов внутри экрана академии. */
defineProps<{ options: { value: T; label: string }[]; label: string }>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <div
    role="tablist"
    :aria-label="label"
    class="mb-5 flex w-fit flex-wrap gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1 dark:border-gray-800 dark:bg-white/[0.04]"
  >
    <button
      v-for="item in options"
      :key="item.value"
      type="button"
      role="tab"
      :aria-selected="model === item.value"
      class="focus-ring inline-flex h-10 items-center rounded-lg px-3.5 text-theme-sm font-semibold sm:h-7.5 transition-colors duration-150"
      :class="
        model === item.value
          ? 'bg-white text-gray-900 shadow-theme-xs dark:bg-gray-800 dark:text-white'
          : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
      "
      @click="model = item.value"
    >
      {{ item.label }}
    </button>
  </div>
</template>
