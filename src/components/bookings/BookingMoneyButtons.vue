<script setup lang="ts">
/** Кнопки денег и закрытия брони; саму форму открывает родитель (BookingMoneyModal). */
import { computed } from 'vue'

import { buttonPrimary, buttonSecondary, buttonSize } from '@/components/academy/ui'
import { hasPermission } from '@/services/rbac'
import { useAuthStore } from '@/stores/auth'
import type { Booking } from '@/types'
import { bookingMoneyActions, type BookingMoneyAction } from '@/utils/bookingMoney'

// compact — строка списка: редкая отмена аванса живёт только в карточке брони.
const props = defineProps<{ booking: Booking; compact?: boolean }>()
defineEmits<{ select: [action: BookingMoneyAction] }>()

const auth = useAuthStore()
const LABEL: Record<BookingMoneyAction, string> = {
  close: 'Закрыть бронь',
  avans: 'Аванс получен',
  reopen: 'Открыть заново',
  undoAvans: 'Отменить аванс',
}
const actions = computed(() =>
  bookingMoneyActions(props.booking, hasPermission(auth.role, 'bookingReopen')).filter(
    (a) => !props.compact || a !== 'undoAvans',
  ),
)
</script>

<template>
  <div v-if="actions.length" class="flex flex-wrap gap-2">
    <button
      v-for="action in actions"
      :key="action"
      type="button"
      class="flex-1"
      :class="[action === 'close' ? buttonPrimary : buttonSecondary, buttonSize.sm]"
      @click.stop="$emit('select', action)"
    >
      {{ LABEL[action] }}
    </button>
  </div>
</template>
