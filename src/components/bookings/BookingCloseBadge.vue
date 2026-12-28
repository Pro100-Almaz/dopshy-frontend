<script setup lang="ts">
/** Игра прошла, а бронь не закрыли — красный; закрыта — нейтральный; иначе пусто. */
defineProps<{ needsClose?: boolean; closed?: boolean }>()
</script>

<template>
  <span
    v-if="needsClose || closed"
    class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold"
    :class="
      needsClose
        ? 'bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-400'
        : 'bg-gray-100 text-gray-600 dark:bg-white/5 dark:text-gray-300'
    "
    >{{ needsClose ? 'Не закрыта' : 'Закрыта' }}</span
  >
</template>
