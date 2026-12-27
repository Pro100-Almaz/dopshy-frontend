<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { Loader2, AlertTriangle, Ruler, Users, ChevronLeft, ChevronRight, ArrowRight, Repeat } from 'lucide-vue-next'

import AdminLayout from '@/components/layout/AdminLayout.vue'
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue'
import WeekGrid from '@/views/Booking/components/WeekGrid.vue'
import CreateBookingModal from '@/views/Booking/components/CreateBookingModal.vue'

import { buttonSecondary, buttonSize } from '@/components/academy/ui'
import type { Field } from '@/types'
import {
  getManagerFields,
  getManagerWeek,
  toISO,
  formatPrice,
  REPEAT_MODE_LABEL,
  type WeekSlots,
} from '@/services/booking'
import { useBookingStore } from '@/stores/booking'
import { useMediaQuery } from '@/composables/useMediaQuery'

const currentPageTitle = 'Слоты полей'

const fields = ref<Field[]>([])
const selectedFieldId = ref('')
const week = ref<WeekSlots>({ days: [], rows: [] })
const store = useBookingStore()

const fieldsLoading = ref(true)
const slotsLoading = ref(false)
const loadError = ref('')
const pageOffset = ref(0) // 0 = текущая страница

// Десктоп (lg+) — неделя целиком; мобильный — 4 дня, чтобы сетка влезала в экран.
const isDesktop = useMediaQuery('(min-width: 1024px)')
const dayCount = computed(() => (isDesktop.value ? 7 : 4))

// У сотрудников (админ / супер-админ / менеджер) горизонт бронирования не ограничен —
// они могут листать сетку сколь угодно далеко вперёд. Лимит остаётся только на
// клиентской стороне (см. WeekScheduleModal.vue, HORIZON_DAYS).

const selectedField = computed(
  () => fields.value.find((f) => f.id === selectedFieldId.value) ?? null,
)
const grouped = computed(() => store.intervalGroups)

function startISO(offset: number): string {
  const base = new Date()
  base.setHours(0, 0, 0, 0)
  base.setDate(base.getDate() + offset * dayCount.value)
  return toISO(base)
}

const rangeLabel = computed(() => {
  const d = week.value.days
  if (!d.length) return ''
  const a = d[0].label
  const b = d[d.length - 1].label
  return a.month === b.month
    ? `${a.day}–${b.day} ${a.month}`
    : `${a.day} ${a.month} – ${b.day} ${b.month}`
})

async function loadWeek() {
  const field = selectedField.value
  if (!field) return
  slotsLoading.value = true
  loadError.value = ''
  store.setField(field)
  try {
    week.value = await getManagerWeek(field, startISO(pageOffset.value), new Date(), dayCount.value)
  } catch {
    week.value = { days: [], rows: [] } // не показываем занятость прошлой недели под новой датой
    loadError.value = 'Не удалось загрузить расписание.'
  } finally {
    slotsLoading.value = false
  }
}

// ── Модалка создания брони ─────────────────────────
const showBookingModal = ref(false)
const bookingDraftCreated = ref(false)

// Черновик создан внутри модалки.
function onBookingCreated() {
  bookingDraftCreated.value = true
}

// При закрытии модалки после создания черновика перезагружаем страницу —
// иначе сетка не всегда сразу отражает только что занятый слот.
function onBookingModalClose() {
  showBookingModal.value = false
  if (bookingDraftCreated.value) {
    window.location.reload()
  }
}

function selectField(id: string) {
  if (id === selectedFieldId.value) return
  selectedFieldId.value = id
  pageOffset.value = 0
}

function prevWeek() {
  if (pageOffset.value <= 0) return
  pageOffset.value--
}
function nextWeek() {
  pageOffset.value++
}

watch([selectedFieldId, pageOffset], loadWeek)

// Переход десктоп ↔ мобильный меняет размер страницы — перезагружаем с начала.
watch(dayCount, () => {
  pageOffset.value = 0
  loadWeek()
})

// ── Живое обновление сетки ──────────────────────────
// Реального времени пока нет — тихо опрашиваем бэкенд каждые 5 секунд и обновляем
// сетку только при реальном изменении данных. Без скелетона (slotsLoading не трогаем)
// и без потери выбора (слоты в сторе ключуются стабильными id), поэтому незаметно.
const POLL_MS = 5000
let pollId: ReturnType<typeof setInterval> | null = null
let silentInFlight = false

async function pollWeek() {
  if (document.hidden) return
  if (!selectedField.value) return
  // Не мешаем первичной/навигационной загрузке и активному бронированию.
  if (fieldsLoading.value || slotsLoading.value || showBookingModal.value) return
  if (silentInFlight) return

  silentInFlight = true
  try {
    const next = await getManagerWeek(
      selectedField.value,
      startISO(pageOffset.value),
      new Date(),
      dayCount.value,
    )
    // Присваиваем только при изменении — иначе лишний ре-рендер и мигание.
    if (JSON.stringify(week.value) !== JSON.stringify(next)) {
      week.value = next
    }
    loadError.value = ''
  } catch {
    /* временный сбой сети — оставляем текущую сетку, следующий тик повторит */
  } finally {
    silentInFlight = false
  }
}

function onVisibility() {
  // Вернулись на вкладку — сразу обновляемся, чтобы не показывать устаревшее.
  if (!document.hidden) pollWeek()
}

async function loadFields() {
  fieldsLoading.value = true
  loadError.value = ''
  try {
    fields.value = await getManagerFields()
  } catch {
    loadError.value = 'Не удалось загрузить поля.'
  } finally {
    fieldsLoading.value = false
  }
  // Смена поля сама запускает loadWeek (watch выше).
  if (fields.value.length) selectedFieldId.value = fields.value[0].id
}

onMounted(() => {
  void loadFields()

  pollId = setInterval(pollWeek, POLL_MS)
  document.addEventListener('visibilitychange', onVisibility)
})

onUnmounted(() => {
  if (pollId) clearInterval(pollId)
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />

    <div class="grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div
        class="min-h-screen rounded-2xl border border-gray-200 bg-white px-5 py-7 dark:border-gray-800 dark:bg-white/[0.03] xl:px-10 xl:py-12"
      >
        <!-- Loading fields -->
        <div v-if="fieldsLoading" class="flex min-h-[60vh] items-center justify-center">
          <Loader2 class="h-8 w-8 animate-spin text-success-700 dark:text-success-400" aria-hidden="true" />
          <span class="sr-only">Загрузка…</span>
        </div>

        <!-- Load error -->
        <div
          v-else-if="loadError && !fields.length"
          role="alert"
          class="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center"
        >
          <AlertTriangle class="h-8 w-8 text-error-500" aria-hidden="true" />
          <p class="text-gray-600 dark:text-gray-400">{{ loadError }}</p>
          <button type="button" :class="[buttonSecondary, buttonSize.md]" @click="loadFields">
            Повторить
          </button>
        </div>

        <!-- No fields -->
        <div
          v-else-if="!fields.length"
          class="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center"
        >
          <AlertTriangle class="h-8 w-8 text-error-500" aria-hidden="true" />
          <p class="text-gray-600 dark:text-gray-400">Пока нет ни одного поля.</p>
        </div>

        <!-- Content -->
        <main v-else class="mx-auto max-w-5xl">
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1
                class="text-2xl font-bold text-gray-900 dark:text-white"
              >
                Расписание слотов
              </h1>
              <p class="mt-2 text-gray-600 dark:text-gray-400">
                Выберите поле и неделю, чтобы посмотреть загруженность.
              </p>
            </div>
          </div>

          <!-- Field selector -->
          <section class="mt-8">
            <h2 class="mb-3 text-base font-semibold text-gray-900 dark:text-white">
              Поле
            </h2>

            <div class="flex flex-wrap gap-2">
              <button
                v-for="f in fields"
                :key="f.id"
                type="button"
                class="flex h-11 items-center rounded-lg border px-4 text-left sm:h-10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success-600"
                :class="
                  f.id === selectedFieldId
                    ? 'border-success-700 bg-success-700 text-white'
                    : 'border-gray-300 text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:text-gray-400 dark:hover:border-gray-500'
                "
                :aria-pressed="f.id === selectedFieldId"
                @click="selectField(f.id)"
              >
                <span class="text-sm font-semibold">{{ f.name }}</span>
              </button>
            </div>
          </section>

          <!-- Schedule (week grid — тот же дизайн, что и на странице поля) -->
          <section class="mt-8">
            <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 class="text-base font-semibold text-gray-900 dark:text-white">
                Неделя
              </h2>

              <!-- Week navigation -->
              <div
                class="flex items-center gap-1 rounded-full border border-gray-200 p-0.5 dark:border-gray-700"
              >
                <button
                  type="button"
                  class="grid h-11 w-11 place-items-center sm:h-9 sm:w-9 rounded-full text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent dark:text-gray-400 dark:hover:bg-gray-800"
                  :disabled="pageOffset <= 0"
                  aria-label="Раньше"
                  @click="prevWeek"
                >
                  <ChevronLeft class="h-4 w-4" aria-hidden="true" />
                </button>
                <span
                  class="min-w-[6.5rem] text-center text-sm font-semibold text-gray-700 dark:text-gray-300"
                  >{{ rangeLabel }}</span
                >
                <button
                  type="button"
                  class="grid h-11 w-11 place-items-center sm:h-9 sm:w-9 rounded-full text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent dark:text-gray-400 dark:hover:bg-gray-800"
                  aria-label="Позже"
                  @click="nextWeek"
                >
                  <ChevronRight class="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <!-- Grid (общий компонент с клиентской стороной). allowRepeat включает
                 правый клик по интервалу → модалка повтора (только для менеджера). -->
            <div
              v-if="loadError"
              role="alert"
              class="flex flex-col items-center gap-4 rounded-xl border border-gray-200 px-4 py-12 text-center dark:border-gray-800"
            >
              <p class="text-gray-600 dark:text-gray-400">{{ loadError }}</p>
              <button type="button" :class="[buttonSecondary, buttonSize.md]" @click="loadWeek">
                Повторить
              </button>
            </div>
            <WeekGrid v-else :week="week" :loading="slotsLoading" allow-repeat />
            <p class="mt-2 text-xs text-gray-600 dark:text-gray-400">
              Совет: выделите слоты, затем кликните правой кнопкой по интервалу, чтобы задать повтор.
            </p>
          </section>

          <!-- Мобильная сводка + бронирование (на десктопе — боковая панель) -->
          <div
            v-if="selectedField"
            class="sticky bottom-0 z-20 mt-8 border-t border-gray-200 bg-white/95 py-4 backdrop-blur lg:hidden dark:border-gray-800 dark:bg-gray-900/95"
          >
            <div
              v-if="store.count > 0"
              class="mb-3 max-h-32 space-y-2 overflow-y-auto pr-1"
            >
              <div v-for="g in grouped" :key="g.date">
                <p class="text-[11px] font-semibold uppercase text-gray-500 dark:text-gray-400">{{ g.label }}</p>
                <ul class="mt-1 space-y-1">
                  <li
                    v-for="iv in g.intervals"
                    :key="iv.id"
                    class="flex items-center justify-between gap-2 text-sm"
                  >
                    <span class="flex items-center gap-1.5 text-gray-700 dark:text-gray-300">
                      {{ iv.start }}–{{ iv.end }}
                      <Repeat
                        v-if="store.ruleFor(iv.id)"
                        class="h-3 w-3 text-success-700 dark:text-success-400"
                        aria-hidden="true"
                      />
                    </span>
                    <span class="text-gray-500 dark:text-gray-400">{{ formatPrice(iv.lineTotal) }}</span>
                  </li>
                </ul>
              </div>
            </div>

            <div class="flex items-center gap-3">
              <div class="min-w-0">
                <p class="text-[11px] text-gray-500 dark:text-gray-400">
                  {{ store.count > 0 ? `Выбрано слотов: ${store.count}` : 'Выберите слоты' }}
                </p>
                <p class="text-lg font-bold text-gray-900 dark:text-white/90">
                  {{ formatPrice(store.projectedTotal) }}
                </p>
              </div>
              <button
                type="button"
                :disabled="store.count === 0"
                class="ml-auto flex shrink-0 items-center justify-center gap-2 rounded-full bg-success-700 px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-success-800 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
                @click="showBookingModal = true"
              >
                Забронировать <ArrowRight class="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </main>
      </div>

      <aside class="hidden lg:block">
        <div
          v-if="selectedField"
          class="sticky top-24 rounded-2xl border border-gray-200 bg-white p-6 shadow-theme-sm dark:border-gray-800 dark:bg-gray-900"
        >
          <h2 class="text-lg font-bold text-gray-900 dark:text-white">Ваш выбор</h2>
          <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">{{ selectedField.name }}</p>

          <dl class="mt-5 flex flex-wrap gap-x-8 gap-y-3 text-sm text-gray-700 dark:text-gray-300">
            <div v-if="selectedField.sizeMeters" class="flex items-center gap-2">
              <Ruler class="h-4 w-4 text-success-700 dark:text-success-400" aria-hidden="true" />
              <dt>Размер:</dt>
              <dd>{{ selectedField.sizeMeters }}</dd>
            </div>
            <div class="flex items-center gap-2">
              <Users class="h-4 w-4 text-success-700 dark:text-success-400" aria-hidden="true" />
              <dt>Вместимость:</dt>
              <dd>{{ selectedField.capacity }}</dd>
            </div>
          </dl>

          <div v-if="store.count === 0" class="mt-6 text-sm text-gray-500 dark:text-gray-400">
            Выберите слоты в расписании.
          </div>
          <div v-else class="mt-5 space-y-4">
            <div v-for="g in grouped" :key="g.date">
              <p class="text-xs font-semibold uppercase text-gray-500 dark:text-gray-400">{{ g.label }}</p>
              <ul class="mt-1.5 space-y-1.5">
                <li
                  v-for="iv in g.intervals"
                  :key="iv.id"
                  class="flex items-center justify-between gap-2 text-sm"
                >
                  <span class="flex min-w-0 flex-col text-gray-700 dark:text-gray-300">
                    <span class="flex items-center gap-1.5">
                      {{ iv.start }}–{{ iv.end }}
                      <Repeat
                        v-if="store.ruleFor(iv.id)"
                        class="h-3 w-3 text-success-700 dark:text-success-400"
                        aria-hidden="true"
                      />
                    </span>
                    <span
                      v-if="store.ruleFor(iv.id)"
                      class="text-[10px] text-success-700 dark:text-success-400"
                    >
                      {{ REPEAT_MODE_LABEL[store.ruleFor(iv.id)!.mode] }} · до
                      {{ store.ruleFor(iv.id)!.until }} · ×{{ iv.count }}
                    </span>
                  </span>
                  <span class="shrink-0 text-right text-gray-600 dark:text-gray-400">
                    {{ formatPrice(iv.lineTotal) }}
                    <span v-if="iv.count > 1" class="block text-xs text-gray-500 dark:text-gray-400">
                      {{ formatPrice(iv.price) }} × {{ iv.count }}
                    </span>
                  </span>
                </li>
              </ul>
            </div>
          </div>

          <div class="mt-6 flex items-center justify-between border-t border-gray-200 pt-4 dark:border-gray-800">
            <span class="text-sm text-gray-500 dark:text-gray-400">Итого</span>
            <span class="text-2xl font-bold text-gray-900 dark:text-white">{{ formatPrice(store.projectedTotal) }}</span>
          </div>

          <button
            type="button"
            :disabled="store.count === 0"
            class="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-success-700 px-6 py-3.5 text-base font-semibold text-white transition-colors hover:bg-success-800 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400 dark:disabled:bg-gray-800"
            @click="showBookingModal = true"
          >
            Забронировать <ArrowRight class="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </aside>
    </div>

    <CreateBookingModal
      :open="showBookingModal"
      @close="onBookingModalClose"
      @created="onBookingCreated"
    />
  </AdminLayout>
</template>
