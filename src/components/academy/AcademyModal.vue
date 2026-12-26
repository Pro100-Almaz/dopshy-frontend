<script setup lang="ts">
/** Оболочка модалок академии: заголовок, крестик, ширина. Содержимое — слот. */
import { X } from 'lucide-vue-next'

import Modal from '@/components/ui/Modal.vue'
import { buttonGhost, buttonSize } from './ui'

withDefaults(defineProps<{ title: string; subtitle?: string; width?: string }>(), {
  subtitle: '',
  width: 'max-w-md',
})
defineEmits<{ close: [] }>()
</script>

<template>
  <Modal :fullScreenBackdrop="true" @close="$emit('close')">
    <template #body>
      <div
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        class="relative z-10 w-full rounded-2xl bg-white p-5 shadow-theme-xl dark:bg-gray-900 sm:p-6"
        :class="width"
      >
        <div class="mb-5 flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 class="text-lg font-bold text-gray-900 dark:text-white">{{ title }}</h2>
            <p v-if="subtitle" class="mt-1 text-theme-sm text-gray-600 dark:text-gray-400">
              {{ subtitle }}
            </p>
          </div>
          <button
            type="button"
            aria-label="Закрыть"
            :class="[buttonGhost, buttonSize.sm]"
            @click="$emit('close')"
          >
            <X class="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        <slot />
      </div>
    </template>
  </Modal>
</template>
