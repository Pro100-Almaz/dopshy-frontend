<script setup lang="ts">
/** «Права менеджеров академий»: кому можно продлевать и замораживать абонементы. */
import { computed, onMounted, ref } from 'vue'
import { ShieldCheck } from 'lucide-vue-next'

import {
  listAcademyManagers,
  setManagerTermsPermission,
  type AcademyManager,
} from '@/services/academySubscriptions'
import { setPending, type PendingMap } from '@/utils/pending'
import StateBlock from './StateBlock.vue'
import StatusPill from './StatusPill.vue'
import { panelHeader, panelHint, panelTitle } from './ui'

const managers = ref<AcademyManager[]>([])
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const savingIds = ref<PendingMap<number>>({})

const state = computed(() => {
  if (loading.value) return 'loading' as const
  if (loadError.value) return 'error' as const
  return managers.value.length ? ('ready' as const) : ('empty' as const)
})

async function load() {
  loading.value = true
  try {
    managers.value = await listAcademyManagers()
    loadError.value = ''
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : 'Не удалось загрузить менеджеров.'
  } finally {
    loading.value = false
  }
}
onMounted(load)

const isAllowed = (manager: AcademyManager) =>
  manager.permissions?.canManageSubscriptionTerms === true

async function toggle(manager: AcademyManager, event: Event) {
  const box = event.target as HTMLInputElement
  const allowed = box.checked
  savingIds.value = setPending(savingIds.value, manager.id, true)
  actionError.value = ''
  try {
    await setManagerTermsPermission(manager.id, allowed)
    manager.permissions = { canManageSubscriptionTerms: allowed }
  } catch (e) {
    // Право не сохранилось — галочка обязана вернуться назад.
    box.checked = !allowed
    actionError.value = e instanceof Error ? e.message : 'Не удалось изменить право.'
  } finally {
    savingIds.value = setPending(savingIds.value, manager.id, false)
  }
}
</script>

<template>
  <div>
    <div :class="panelHeader">
      <div>
        <h2 :class="panelTitle">Права менеджеров академий</h2>
        <p :class="panelHint">Каждое продление и заморозка пишутся в историю абонемента.</p>
      </div>
    </div>
    <p v-if="actionError" class="px-5 pt-4 text-theme-sm text-error-700 sm:px-6" role="alert">
      {{ actionError }}
    </p>
    <StateBlock
      :state="state"
      :error="loadError"
      :rows="3"
      empty-title="Менеджеров академий нет"
      empty-hint="Здесь появятся сотрудники с ролью менеджера футбола или бокса."
      @retry="load"
    >
      <template #icon><ShieldCheck class="h-5 w-5" aria-hidden="true" /></template>
      <ul class="divide-y divide-gray-100 dark:divide-gray-800/70">
        <li
          v-for="manager in managers"
          :key="manager.id"
          class="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6"
        >
          <div class="min-w-0">
            <p class="flex items-center gap-2 text-theme-sm font-semibold dark:text-white">
              {{ manager.username }}
              <StatusPill>{{ manager.role === 'boxing_manager' ? 'Бокс' : 'Футбол' }}</StatusPill>
            </p>
            <p class="truncate text-theme-xs text-gray-600 dark:text-gray-400">
              {{ manager.email }}
            </p>
          </div>
          <label
            class="flex min-h-10 cursor-pointer items-center gap-2 text-theme-sm text-gray-800 dark:text-gray-200"
          >
            <input
              type="checkbox"
              :checked="isAllowed(manager)"
              :disabled="savingIds[manager.id]"
              class="h-4 w-4 rounded border-gray-300 text-pitch-600 focus:ring-pitch-500"
              @change="toggle(manager, $event)"
            />
            Может продлевать и замораживать абонементы
          </label>
        </li>
      </ul>
    </StateBlock>
  </div>
</template>
