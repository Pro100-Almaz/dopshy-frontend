<script setup lang="ts">
/**
 * Ученики академии: у кого абонемент действует, у кого заканчивается, кого
 * нужно догнать после пробного. Срок и статус видны прямо в строке, действия —
 * в меню строки, история и комментарии — в карточке (клик по имени).
 *
 * Второй переключатель — «Все виды спорта»: раньше кросс-спортивный список
 * (GET /manager/academy_users без group_type) жил на отдельной странице, но
 * заводить два похожих списка учеников неудобно менеджеру. Здесь один список
 * с двумя источниками данных: sport-scoped ручки для обычного режима и
 * менеджерские — когда включено «Все» (там же обрабатываются sibling-записи
 * при переносе ребёнка в другой вид спорта).
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArchiveRestore,
  Banknote,
  EllipsisVertical,
  GraduationCap,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-vue-next'

import AdminLayout from '@/components/layout/AdminLayout.vue'
import { ChevronDownIcon } from '@/icons'
import AcademyHeader from '@/components/academy/AcademyHeader.vue'
import DropdownMenu from '@/components/common/DropdownMenu.vue'
import ContactActions from '@/components/academy/ContactActions.vue'
import PersonCell from '@/components/academy/PersonCell.vue'
import StateBlock from '@/components/academy/StateBlock.vue'
import StatusPill from '@/components/academy/StatusPill.vue'
import StudentCardModal from '@/components/academy/StudentCardModal.vue'
import StudentDeleteModal from '@/components/academy/StudentDeleteModal.vue'
import PaymentReceiveModal from '@/components/academy/PaymentReceiveModal.vue'
import SubscriptionActionModal from '@/components/academy/SubscriptionActionModal.vue'
import SubscriptionCreateModal from '@/components/academy/SubscriptionCreateModal.vue'
import Modal from '@/components/ui/Modal.vue'
import {
  buttonGhost,
  buttonPrimary,
  buttonSecondary,
  buttonSize,
  input,
  inputSm,
  label as labelClass,
  panel,
  select,
  td,
  th,
} from '@/components/academy/ui'
import { useBotHandoff } from '@/composables/useBotHandoff'
import {
  assignAcademyUser,
  assignStudent as assignAcademyStudent,
  createAcademyUser,
  createStudent,
  deassignAcademyUser,
  deassignStudent,
  listAcademyUsers,
  listGroups,
  listStudents,
  updateAcademyUser,
  updateStudent,
  SPORTS,
  SPORT_KEYS,
  type AcademyUserExperience,
  type AcademyUserSchoolShift,
  type AcademyGroup,
  type AcademyStudent,
  type SportKey,
} from '@/services/academy'
import {
  setStudentArchived,
  updateClient,
  type Subscription,
} from '@/services/academySubscriptions'
import { hasPermission, permittedAcademySports } from '@/services/rbac'
import { useAcademyStore } from '@/stores/academy'
import { useAuthStore } from '@/stores/auth'
import { setPending, type PendingMap } from '@/utils/pending'
import {
  allowedTermActions,
  paidTerm,
  formatDay,
  normalizeKzPhone,
  stateMeta,
  type TermAction,
} from '@/utils/subscription'

const props = defineProps<{ sport: SportKey }>()

const route = useRoute()
const router = useRouter()
const academy = useAcademyStore()
const auth = useAuthStore()
const filters = academy.studentFilters
const {
  load: loadHandoff,
  stateFor: handoffFor,
  isPending: handoffPending,
  toggle: toggleHandoff,
  error: handoffError,
  canToggle: canHandoff,
} = useBotHandoff()

/** Виден только тем, кому не привязан один вид спорта (см. rbac.ts). */
const canViewAllSports = computed(() => hasPermission(auth.role, 'academyUsers'))
const showAllSports = ref(false)

type ScopeOption = SportKey | 'all'

/**
 * Один выпадающий список вместо переключателя направления в шапке (он
 * скрыт через hideSportSwitcher) и двух некрасивых кнопок-вкладок: сюда же
 * переехал выбор футбол/бокс, чтобы не дублировать один и тот же контрол.
 */
const scopeOptions = computed(() => {
  const options: { value: ScopeOption; label: string }[] = []
  if (canViewAllSports.value) options.push({ value: 'all', label: 'Все виды спорта' })
  options.push(
    ...permittedAcademySports(auth.role).map((key) => ({ value: key, label: SPORTS[key].label })),
  )
  return options
})

const scopeSelection = computed<ScopeOption>({
  get: () => (showAllSports.value ? 'all' : props.sport),
  set: (value) => {
    if (value === 'all') {
      showAllSports.value = true
      return
    }
    showAllSports.value = false
    if (value !== props.sport) {
      router.push(route.path.replace(`/${props.sport}`, `/${value}`))
    }
  },
})

const students = ref<AcademyStudent[]>([])
const groupsBySport = ref<Record<SportKey, AcademyGroup[]>>({ football: [], boxing: [] })
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const savingIds = ref<PendingMap<number>>({})
const notice = ref('')
const assigningStudent = ref<AcademyStudent | null>(null)
const assigningSport = ref<SportKey>(props.sport)
const assigningGroupId = ref('')
const groupQuery = ref('')
const groupAssigning = ref(false)
const groupAssignError = ref('')
const createOpen = ref(false)
const createSaving = ref(false)
const createError = ref('')
const createForm = ref({
  name: '',
  birthYear: '',
  parentPhone: '',
  groupId: '',
  experience: '' as AcademyUserExperience | '',
  schoolShift: '' as AcademyUserSchoolShift | '',
})
const editingStudent = ref<AcademyStudent | null>(null)
const editSaving = ref(false)
const editError = ref('')
const editForm = ref({
  name: '',
  birthYear: '',
  birthDate: '',
  parentName: '',
  parentPhone: '',
  totalTrials: '',
  experience: '' as AcademyUserExperience | '',
  schoolShift: '' as AcademyUserSchoolShift | '',
})
/** Открытая модалка над конкретным учеником; направление фиксируем при открытии. */
type StudentDialog =
  | {
      kind: 'card' | 'create' | 'delete' | 'cancel' | 'pay'
      student: AcademyStudent
      sport: SportKey
    }
  | { kind: TermAction; student: AcademyStudent; sport: SportKey }
const dialog = ref<StudentDialog | null>(null)

const archivedMode = computed(() => filters.mode === 'archived')
/** В общем списке направление знают только sport-scoped ответы — запоминаем его по id. */
const sportById = ref(new Map<number, SportKey>())

/**
 * Общий список не содержит абонементов, поэтому дополняем его строками
 * направлений. Архив целиком берём из направлений.
 */
async function loadAllSports(): Promise<AcademyStudent[]> {
  const [all, ...bySport] = await Promise.all([
    archivedMode.value ? Promise.resolve([]) : listAcademyUsers(),
    ...SPORT_KEYS.map((sport) => listStudents(sport, undefined, archivedMode.value)),
  ])
  const sports = new Map<number, SportKey>()
  const scoped = new Map<number, AcademyStudent>()
  bySport.forEach((list, index) => {
    for (const student of list) {
      sports.set(student.id, SPORT_KEYS[index])
      scoped.set(student.id, student)
    }
  })
  sportById.value = sports
  if (archivedMode.value) return Array.from(scoped.values())

  return all
    .map((student) => {
      const extra = scoped.get(student.id)
      return extra
        ? {
            ...student,
            current_subscription: extra.current_subscription,
            pending_renewal: extra.pending_renewal,
            parent_name: extra.parent_name,
            child_birth_date: extra.child_birth_date,
          }
        : student
    })
    .filter(
      (student) =>
        filters.mode === 'all' || (student.subscribed === true) === (filters.mode === 'subscribed'),
    )
}

async function loadGroupOptions() {
  try {
    groupsBySport.value = {
      ...groupsBySport.value,
      [props.sport]: await listGroups(props.sport),
    }
  } catch {
    groupsBySport.value = { ...groupsBySport.value, [props.sport]: [] }
  }

  if (!showAllSports.value) return

  const otherSport: SportKey = props.sport === 'football' ? 'boxing' : 'football'
  try {
    groupsBySport.value = { ...groupsBySport.value, [otherSport]: await listGroups(otherSport) }
  } catch {
    groupsBySport.value = { ...groupsBySport.value, [otherSport]: [] }
  }
}

let loadSeq = 0

async function load() {
  const seq = ++loadSeq
  loading.value = true
  dialog.value = null
  actionError.value = ''
  try {
    const next = showAllSports.value
      ? await loadAllSports()
      : await listStudents(
          props.sport,
          filters.mode === 'all' || archivedMode.value ? undefined : filters.mode === 'subscribed',
          archivedMode.value,
        )
    // Вкладку успели сменить — ответ прошлой уже не нужен.
    if (seq !== loadSeq) return
    students.value = next
    loadError.value = ''
  } catch (e) {
    if (seq !== loadSeq) return
    loadError.value = e instanceof Error ? e.message : 'Не удалось загрузить учеников'
  } finally {
    if (seq === loadSeq) loading.value = false
  }

  await loadGroupOptions()

  loadHandoff()
}

onMounted(() => {
  void load()
})
watch([() => props.sport, () => filters.mode, showAllSports], () => {
  notice.value = ''
  void load()
})

/** id группы → название и вид спорта — нужно только когда включено «Все». */
const groupIndex = computed(() => {
  const map = new Map<number, { name: string; sport: SportKey }>()
  for (const sport of SPORT_KEYS) {
    for (const group of groupsBySport.value[sport]) {
      const id = Number(group.group_id ?? group.id)
      if (!Number.isFinite(id) || map.has(id)) continue
      map.set(id, { name: group.group_name || 'Без названия', sport })
    }
  }
  return map
})

function groupNameOf(student: AcademyStudent): string {
  const groupId = Number(student.assigned_group_id)
  const known = Number.isFinite(groupId) ? groupIndex.value.get(groupId) : undefined
  return student.assigned_group_name || student.assigned_group || known?.name || ''
}

function sportOf(student: AcademyStudent): SportKey | null {
  if (!showAllSports.value) return props.sport
  const known = sportById.value.get(student.id)
  if (known) return known
  const groupId = Number(student.assigned_group_id)
  return Number.isFinite(groupId) ? (groupIndex.value.get(groupId)?.sport ?? null) : null
}

function phoneOf(student: AcademyStudent): string {
  return student.parent_phone || ''
}

/** Все группы выбранного охвата — а не только те, где уже кто-то учится. */
const groupOptions = computed(() => {
  const sports = showAllSports.value ? SPORT_KEYS : [props.sport]
  const names = new Set<string>()
  for (const sport of sports) {
    for (const group of groupsBySport.value[sport]) {
      names.add(group.group_name || 'Без названия')
    }
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b, 'ru'))
})

function dedupeGroups(
  rows: AcademyGroup[],
): { id: number; name: string; active: boolean | null }[] {
  const byId = new Map<number, { id: number; name: string; active: boolean | null }>()
  for (const group of rows) {
    const id = Number(group.group_id ?? group.id)
    if (!Number.isFinite(id) || byId.has(id)) continue
    byId.set(id, { id, name: group.group_name || 'Без названия', active: group.is_active ?? null })
  }
  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name, 'ru'))
}

/** Группы текущего спорта — пикер в форме создания (только для sport-scoped создания). */
const currentSportGroupOptions = computed(() => dedupeGroups(groupsBySport.value[props.sport]))

/** Группы выбранного в модалке назначения вида спорта, с поиском. */
const assignGroupOptions = computed(() => {
  const sport = showAllSports.value ? assigningSport.value : props.sport
  const options = dedupeGroups(groupsBySport.value[sport])
  const q = groupQuery.value.trim().toLowerCase()
  return q ? options.filter((group) => group.name.toLowerCase().includes(q)) : options
})

const filtered = computed(() => {
  const query = filters.query.trim().toLowerCase()
  const digits = query.replace(/\D/g, '')

  return students.value.filter((student) => {
    if (filters.groupId !== 'all' && groupNameOf(student) !== filters.groupId) return false
    if (!query) return true

    const nameHit = student.name.toLowerCase().includes(query)
    const groupHit = groupNameOf(student).toLowerCase().includes(query)
    const phoneHit = digits.length > 1 && phoneOf(student).replace(/\D/g, '').includes(digits)
    return nameHit || groupHit || phoneHit
  })
})

const filtersActive = computed(() => filters.query.trim() !== '' || filters.groupId !== 'all')

const state = computed(() => {
  if (loading.value) return 'loading' as const
  if (loadError.value) return 'error' as const
  if (!filtered.value.length) return 'empty' as const
  return 'ready' as const
})

const emptyCopy = computed(() => {
  if (filtersActive.value) {
    return {
      title: 'Ничего не нашлось',
      hint: 'Ни один ученик не подходит под фильтры. Сбросьте их, чтобы увидеть весь список.',
    }
  }
  switch (filters.mode) {
    case 'archived':
      return {
        title: 'Архив пуст',
        hint: 'Сюда попадают ученики, которых отправили в архив. Их история сохраняется.',
      }
    case 'subscribed':
      return {
        title: 'Абонементов пока нет',
        hint: 'Оформите абонемент ученику — после подтверждения оплаты он появится здесь.',
      }
    case 'unsubscribed':
      return {
        title: 'Все дети оформлены',
        hint: 'Здесь появятся те, кто пришёл на пробное, но ещё не оплатил абонемент.',
      }
    default:
      return {
        title: 'Учеников пока нет',
        hint: 'Добавьте ученика или дождитесь заявок на пробное из бота.',
      }
  }
})

function isSaving(student: AcademyStudent): boolean {
  return savingIds.value[student.id] === true
}

function setSaving(student: AcademyStudent, value: boolean) {
  savingIds.value = setPending(savingIds.value, student.id, value)
}

function resetFilters() {
  filters.query = ''
  filters.groupId = 'all'
}

function resetCreateForm() {
  groupQuery.value = ''
  createForm.value = {
    name: '',
    birthYear: '',
    parentPhone: '',
    groupId: '',
    experience: '',
    schoolShift: '',
  }
  createError.value = ''
}

function selectDefaultCreateGroup() {
  const group =
    currentSportGroupOptions.value.find((item) => item.active !== false) ??
    currentSportGroupOptions.value[0]
  createForm.value.groupId = group ? String(group.id) : ''
}

async function openCreate() {
  resetCreateForm()
  createOpen.value = true
  if (!showAllSports.value) {
    if (!groupsBySport.value[props.sport].length) {
      await loadGroupOptions()
    }
    selectDefaultCreateGroup()
  }
}

function closeCreate() {
  if (createSaving.value) return
  createOpen.value = false
}

/**
 * Год рождения приходит из `<input type="number">`: Vue кастует v-model к
 * числу автоматически, даже без модификатора `.number` — значение здесь может
 * быть и строкой, и числом, поэтому оборачиваем в `String()` перед `.trim()`.
 */
function optionalNumber(value: string | number): number | null | undefined {
  const trimmed = String(value).trim()
  if (!trimmed) return undefined
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

async function saveCreate() {
  if (createSaving.value) return

  const name = createForm.value.name.trim()
  const birthYear = optionalNumber(createForm.value.birthYear)

  if (!name) {
    createError.value = 'Введите имя ученика.'
    return
  }
  if (birthYear === null) {
    createError.value = 'Год рождения должен быть числом.'
    return
  }

  const groupValue = showAllSports.value ? '' : String(createForm.value.groupId).trim()
  const groupId = Number(groupValue)
  // Ученик без группы создаётся только общей ручкой /manager/academy_users (админы).
  if (!groupValue && !canViewAllSports.value) {
    createError.value = 'Выберите группу.'
    return
  }

  createSaving.value = true
  createError.value = ''
  try {
    const profile = {
      name,
      ...(birthYear !== undefined ? { birth_year: birthYear } : {}),
      ...(createForm.value.parentPhone.trim()
        ? { parent_phone: createForm.value.parentPhone.trim() }
        : {}),
      total_trials: 0,
      subscribed: false,
      ...(createForm.value.experience ? { experience: createForm.value.experience } : {}),
      ...(createForm.value.schoolShift ? { school_shift: createForm.value.schoolShift } : {}),
    }

    if (groupValue && Number.isFinite(groupId) && groupId > 0) {
      await createStudent(props.sport, { ...profile, assigned_group_id: groupId })
    } else {
      await createAcademyUser(profile)
    }

    createOpen.value = false
    await load()
  } catch (e) {
    createError.value =
      e instanceof Error ? e.message : 'Не удалось создать ученика. Проверьте API.'
  } finally {
    createSaving.value = false
  }
}

function openEdit(student: AcademyStudent) {
  editingStudent.value = student
  editForm.value = {
    name: student.name,
    birthYear: student.birth_year == null ? '' : String(student.birth_year),
    parentPhone: student.parent_phone ?? '',
    birthDate: student.child_birth_date?.slice(0, 10) ?? '',
    parentName: student.parent_name ?? '',
    totalTrials: student.total_trials == null ? '' : String(student.total_trials),
    experience: student.experience ?? '',
    schoolShift: student.school_shift ?? '',
  }
  editError.value = ''
}

/** Родителя уже сохранили, а ученика нет: в списке остались старые данные. */
let parentSaved = false

function closeEdit() {
  if (editSaving.value) return
  editingStudent.value = null
  if (parentSaved) void load()
  parentSaved = false
}

async function saveEdit() {
  const student = editingStudent.value
  if (!student || editSaving.value) return

  const name = editForm.value.name.trim()
  const birthYear = optionalNumber(editForm.value.birthYear)
  // Поле type="number" отдаёт число, а не строку — .trim() на нём падал.
  const totalTrials = optionalNumber(editForm.value.totalTrials)
  const oldPhone = student.parent_phone || ''
  // Нетронутый номер не проверяем: иностранный не должен мешать другим правкам.
  const phoneTouched = editForm.value.parentPhone.trim() !== oldPhone.trim()
  const newPhone = phoneTouched ? normalizeKzPhone(editForm.value.parentPhone) : null
  const parentName = editForm.value.parentName.trim()

  if (!name) {
    editError.value = 'Введите имя ученика.'
    return
  }
  if (birthYear === null) {
    editError.value = 'Год рождения должен быть числом.'
    return
  }
  if (totalTrials === null) {
    editError.value = 'Количество пробных должно быть числом.'
    return
  }

  if (phoneTouched && !newPhone) {
    editError.value = 'Укажите телефон родителя: 11 цифр, например +7 701 123 45 67.'
    return
  }

  editSaving.value = true
  editError.value = ''
  try {
    // Родитель общий для всех его детей: ФИО и телефон меняем у клиента, а не
    // у одного ученика, иначе от номера «отвалятся» оплаты и братья с сёстрами.
    const phoneChanged = newPhone !== null && newPhone !== normalizeKzPhone(oldPhone)
    const nameChanged = parentName !== (student.parent_name ?? '')
    if (oldPhone && (phoneChanged || nameChanged)) {
      await updateClient(sportOf(student) ?? props.sport, oldPhone, {
        ...(nameChanged ? { parent_name: parentName || null } : {}),
        ...(phoneChanged ? { new_phone: newPhone } : {}),
      })
      // Если дальше упадёт правка ученика, повтор должен идти уже с новым номером.
      parentSaved = true
      editingStudent.value = {
        ...student,
        parent_phone: phoneChanged ? newPhone : oldPhone,
        parent_name: parentName,
      }
      if (phoneChanged) editForm.value.parentPhone = newPhone
    }

    const birthDate = editForm.value.birthDate
    const patch = {
      name,
      // Год сервер выводит из даты рождения, когда она есть.
      ...(birthDate ? {} : { birth_year: birthYear ?? null }),
      ...(birthDate !== (student.child_birth_date?.slice(0, 10) ?? '')
        ? { child_birth_date: birthDate || null }
        : {}),
      // У клиента без телефона нет адреса /clients/{phone}: первый номер пишем ученику.
      ...(!oldPhone && newPhone ? { parent_phone: newPhone } : {}),
      ...(!oldPhone && nameChanged ? { parent_name: parentName || null } : {}),
      total_trials: totalTrials ?? 0,
      experience: editForm.value.experience || null,
      school_shift: editForm.value.schoolShift || null,
    }
    const sport = sportOf(student)
    if (sport) await updateStudent(sport, student.id, patch)
    else await updateAcademyUser(student.id, patch)
    editingStudent.value = null
    parentSaved = false
    // Правка родителя меняет и другие строки — перечитываем список.
    await load()
  } catch (e) {
    editError.value = e instanceof Error ? e.message : 'Не удалось сохранить ученика.'
  } finally {
    editSaving.value = false
  }
}

function openGroupAssign(student: AcademyStudent) {
  assigningStudent.value = student
  assigningSport.value = showAllSports.value ? (sportOf(student) ?? props.sport) : props.sport
  assigningGroupId.value = showAllSports.value ? '' : String(student.assigned_group_id ?? '')
  groupQuery.value = ''
  groupAssignError.value = ''
}

function closeGroupAssign() {
  if (groupAssigning.value) return
  assigningStudent.value = null
}

function selectAssignSport(sport: SportKey) {
  assigningSport.value = sport
  assigningGroupId.value = ''
}

async function assignToGroup() {
  const student = assigningStudent.value
  const groupId = Number(assigningGroupId.value)
  if (!student || !Number.isFinite(groupId) || groupId <= 0) {
    groupAssignError.value = 'Выберите группу.'
    return
  }

  groupAssigning.value = true
  groupAssignError.value = ''
  try {
    if (showAllSports.value) {
      await assignAcademyUser(student.id, { group_id: groupId })
      assigningStudent.value = null
      // Назначение в другой вид спорта может создать sibling-запись — проще
      // перечитать список целиком, чем аккуратно патчить его локально.
      await load()
    } else {
      await assignAcademyStudent(props.sport, student.id, { group_id: groupId })
      const group = assignGroupOptions.value.find((item) => item.id === groupId)
      students.value = students.value.map((item) =>
        item.id === student.id
          ? {
              ...item,
              assigned_group_id: groupId,
              assigned_group_name: group?.name ?? item.assigned_group_name,
              assigned_group: group?.name ?? item.assigned_group,
            }
          : item,
      )
      assigningStudent.value = null
    }
  } catch (e) {
    groupAssignError.value =
      e instanceof Error ? e.message : 'Не удалось назначить группу. Проверьте API.'
  } finally {
    groupAssigning.value = false
  }
}

async function deassignFromGroup(student: AcademyStudent) {
  setSaving(student, true)
  actionError.value = ''
  try {
    if (showAllSports.value) {
      await deassignAcademyUser(student.id)
    } else {
      await deassignStudent(props.sport, student.id)
    }
    students.value = students.value.map((item) =>
      item.id === student.id
        ? { ...item, assigned_group_id: null, assigned_group_name: null, assigned_group: '' }
        : item,
    )
  } catch (e) {
    actionError.value = e instanceof Error ? e.message : 'Не удалось снять группу.'
  } finally {
    setSaving(student, false)
  }
}

// ── Абонементы, архив, меню строки ──────────────────────────────────

const subscriptionOf = (student: AcademyStudent) => student.current_subscription ?? null
const stateOf = (student: AcademyStudent) => subscriptionOf(student)?.display_state ?? null

/**
 * Старые подписчики отмечены галочкой ещё до появления абонементов: у них нет
 * дат, но «Нет абонемента» было бы неправдой.
 */
function statusOf(student: AcademyStudent) {
  return !subscriptionOf(student) && student.subscribed
    ? { label: 'Активен, без дат', tone: 'neutral' as const }
    : stateMeta(stateOf(student))
}

function rowClass(student: AcademyStudent): string {
  if (stateOf(student) === 'expired') return 'bg-error-50/60 dark:bg-error-500/10'
  if (stateOf(student) === 'expiring') return 'bg-warning-50/60 dark:bg-warning-500/10'
  return ''
}

/** Оформить можно только в известном направлении; ученику без группы сначала дают группу. */
function openDialog(kind: StudentDialog['kind'], student: AcademyStudent) {
  const sport = sportOf(student)
  if (sport) dialog.value = { kind, student, sport }
}

const awaitsPayment = (student: AcademyStudent) => stateOf(student) === 'pending_payment'
/** Что оплатить: продление к действующему абонементу либо сам неоплаченный абонемент. */
const unpaidOf = (student: AcademyStudent) =>
  student.pending_renewal ?? (awaitsPayment(student) ? subscriptionOf(student) : null)

function needsSubscription(student: AcademyStudent): boolean {
  const state = stateOf(student)
  return state ? state === 'expired' || state === 'expiring' : !student.subscribed
}

const DIALOG_DONE: Partial<Record<StudentDialog['kind'], string>> = {
  create: 'Абонемент оформлен. Он станет активным, когда внесут оплату.',
  extend: 'Абонемент продлён.',
  freeze: 'Абонемент заморожен.',
  cancel: 'Абонемент отменён.',
}

async function finishDialog() {
  const done = dialog.value
  dialog.value = null
  notice.value = (done && DIALOG_DONE[done.kind]) ?? ''
  await load()
}

async function onPaid(subscription: Subscription) {
  const name = dialog.value?.student.name ?? ''
  dialog.value = null
  notice.value = `${name}: оплата внесена. ${paidTerm(subscription)}`
  await load()
}

async function onPaymentStale(message: string) {
  await load()
  actionError.value = message
}

async function setArchived(student: AcademyStudent, archived: boolean) {
  const sport = sportOf(student)
  if (!sport || isSaving(student)) return
  setSaving(student, true)
  actionError.value = ''
  try {
    await setStudentArchived(sport, student.id, archived)
    students.value = students.value.filter((item) => item.id !== student.id)
    notice.value = archived
      ? `${student.name}: в архиве. Вернуть можно на вкладке «Архив».`
      : `${student.name}: снова в списке учеников.`
  } catch (e) {
    actionError.value = e instanceof Error ? e.message : 'Не удалось изменить архив.'
  } finally {
    setSaving(student, false)
  }
}

const TERM_LABELS: Record<TermAction, string> = {
  extend: 'Продлить',
  freeze: 'Заморозить',
}

/** Отменяет только админ (§5.2 спецификации). */
const canCancel = (student: AcademyStudent) =>
  auth.isAcademyAdmin &&
  ['pending_payment', 'active'].includes(subscriptionOf(student)?.status ?? '')

function menuFor(student: AcademyStudent): { label: string; onClick: () => void }[] {
  const scoped = sportOf(student) !== null
  const card = { label: 'Карточка и комментарии', onClick: () => openDialog('card', student) }
  const remove = { label: 'Удалить навсегда', onClick: () => openDialog('delete', student) }
  if (archivedMode.value) return scoped ? [card, remove] : []

  return [
    ...(scoped ? [card] : []),
    ...allowedTermActions(stateOf(student)).map((action) => ({
      label: TERM_LABELS[action],
      onClick: () => openDialog(action, student),
    })),
    ...(scoped && canCancel(student)
      ? [{ label: 'Отменить абонемент', onClick: () => openDialog('cancel', student) }]
      : []),
    { label: 'Изменить данные', onClick: () => openEdit(student) },
    { label: 'Назначить группу', onClick: () => openGroupAssign(student) },
    ...(student.assigned_group_id
      ? [{ label: 'Снять группу', onClick: () => void deassignFromGroup(student) }]
      : []),
    ...(scoped
      ? [{ label: 'В архив', onClick: () => void setArchived(student, true) }, remove]
      : []),
  ]
}

const MENU_CLASS =
  'absolute right-0 top-full z-40 mt-1 w-56 rounded-xl border border-gray-200 bg-white p-1.5 text-left shadow-theme-lg dark:border-gray-800 dark:bg-gray-900'
const MENU_ITEM_CLASS =
  'focus-ring flex min-h-10 w-full items-center rounded-lg px-3 text-left text-theme-sm text-gray-800 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/[0.06]'

const MODES = [
  { value: 'all' as const, label: 'Все' },
  { value: 'unsubscribed' as const, label: 'Без абонемента' },
  { value: 'subscribed' as const, label: 'С абонементом' },
  { value: 'archived' as const, label: 'Архив' },
]

const tabClass = (active: boolean) =>
  [
    'focus-ring rounded-lg px-3.5 py-1.5 text-theme-sm font-semibold transition-colors duration-150',
    active
      ? 'bg-white text-gray-900 shadow-theme-xs dark:bg-gray-800 dark:text-white'
      : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200',
  ].join(' ')
</script>

<template>
  <AdminLayout>
    <AcademyHeader
      :sport="sport"
      title="Ученики"
      subtitle="Красным — абонемент истёк, жёлтым — осталось три дня или меньше."
      :hide-sport-switcher="true"
    >
      <template #actions>
        <button type="button" :class="[buttonPrimary, buttonSize.sm]" @click="openCreate">
          <Plus class="h-3.5 w-3.5" aria-hidden="true" />
          Добавить ученика
        </button>
        <button
          type="button"
          :class="[buttonSecondary, buttonSize.sm]"
          :disabled="loading"
          @click="load"
        >
          <LoaderCircle
            v-if="loading"
            class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          <RefreshCw v-else class="h-3.5 w-3.5" aria-hidden="true" />
          Обновить
        </button>
      </template>
    </AcademyHeader>

    <section :class="panel">
      <div class="border-b border-gray-200 px-5 py-4 dark:border-gray-800 sm:px-6">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Статус абонемента"
            class="flex w-fit flex-wrap gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1 dark:border-gray-800 dark:bg-white/[0.04]"
          >
            <button
              v-for="mode in MODES"
              :key="mode.value"
              type="button"
              role="tab"
              :aria-selected="filters.mode === mode.value"
              :class="tabClass(filters.mode === mode.value)"
              @click="filters.mode = mode.value"
            >
              {{ mode.label }}
            </button>
          </div>

          <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div v-if="scopeOptions.length > 1" class="relative sm:w-44">
              <label class="sr-only" for="student-scope">Вид спорта</label>
              <select id="student-scope" v-model="scopeSelection" :class="select">
                <option v-for="opt in scopeOptions" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </select>
              <ChevronDownIcon
                class="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
              />
            </div>

            <div class="relative sm:w-52">
              <label class="sr-only" for="student-group">Группа</label>
              <select id="student-group" v-model="filters.groupId" :class="select">
                <option value="all">Все группы</option>
                <option v-for="name in groupOptions" :key="name" :value="name">{{ name }}</option>
              </select>
              <ChevronDownIcon
                class="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
              />
            </div>

            <div class="relative sm:w-64">
              <label class="sr-only" for="student-search">Поиск</label>
              <Search
                class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
                aria-hidden="true"
              />
              <input
                id="student-search"
                v-model="filters.query"
                type="search"
                placeholder="Имя, телефон, группа"
                :class="[inputSm, 'pl-9']"
              />
            </div>
          </div>
        </div>

        <button
          v-if="filtersActive"
          type="button"
          :class="[buttonGhost, buttonSize.sm, 'mt-3']"
          @click="resetFilters"
        >
          <X class="h-3.5 w-3.5" aria-hidden="true" />
          Сбросить фильтры
        </button>
      </div>

      <p
        v-if="notice"
        class="border-b border-pitch-200 bg-pitch-50 px-5 py-3 text-theme-sm text-pitch-800 dark:border-pitch-500/30 dark:bg-pitch-500/10 dark:text-pitch-200 sm:px-6"
        role="status"
      >
        {{ notice }}
      </p>
      <p
        v-if="actionError"
        class="border-b border-error-200 bg-error-50 px-5 py-3 text-theme-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300 sm:px-6"
        role="alert"
      >
        {{ actionError }}
      </p>
      <p
        v-if="handoffError"
        class="border-b border-warning-200 bg-warning-50 px-5 py-3 text-theme-sm text-warning-800 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-200 sm:px-6"
        role="alert"
      >
        {{ handoffError }}
      </p>

      <StateBlock
        :state="state"
        :error="loadError"
        :rows="6"
        :empty-title="emptyCopy.title"
        :empty-hint="emptyCopy.hint"
        @retry="load"
      >
        <template #icon><GraduationCap class="h-5 w-5" aria-hidden="true" /></template>

        <table class="hidden w-full lg:table">
          <thead>
            <tr class="border-b border-gray-200 dark:border-gray-800">
              <th :class="th">Ребёнок</th>
              <th :class="th">Контакт родителя</th>
              <th :class="th">Группа</th>
              <th :class="th">Абонемент до</th>
              <th :class="[th, 'text-right']">Действия</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="student in filtered"
              :key="student.id"
              class="border-b border-gray-100 transition-colors last:border-0 dark:border-gray-800/70"
              :class="rowClass(student) || 'hover:bg-gray-50 dark:hover:bg-white/[0.02]'"
            >
              <td :class="[td, 'w-[24%]']">
                <button
                  type="button"
                  class="focus-ring rounded-lg text-left"
                  :disabled="!sportOf(student)"
                  :title="sportOf(student) ? 'Открыть карточку' : undefined"
                  @click="openDialog('card', student)"
                >
                  <PersonCell
                    :name="student.name"
                    :age="student.age"
                    :birthdate="student.birthdate"
                  />
                </button>
              </td>
              <td :class="[td, 'w-[24%]']">
                <ContactActions
                  :phone="phoneOf(student)"
                  :handoff="handoffFor(phoneOf(student))"
                  :handoff-pending="handoffPending(phoneOf(student))"
                  :can-handoff="canHandoff"
                  @handoff="toggleHandoff(phoneOf(student))"
                />
              </td>
              <td :class="[td, 'w-[18%]']">
                <div class="flex flex-wrap items-center gap-1.5">
                  <StatusPill v-if="groupNameOf(student)" tone="neutral">
                    {{ groupNameOf(student) }}
                  </StatusPill>
                  <span v-else class="text-theme-xs text-gray-600 dark:text-gray-400">
                    Группа не назначена
                  </span>
                  <StatusPill v-if="showAllSports && sportOf(student)" tone="info">
                    {{ SPORTS[sportOf(student)!].label }}
                  </StatusPill>
                </div>
              </td>
              <td :class="[td, 'w-[16%]']">
                <span
                  v-if="subscriptionOf(student)"
                  class="mb-1 block text-theme-sm font-medium tabular-nums text-gray-900 dark:text-white"
                >
                  {{ formatDay(subscriptionOf(student)!.end_date) }}
                  <span
                    v-if="awaitsPayment(student)"
                    class="block text-theme-xs font-normal text-gray-600 dark:text-gray-400"
                  >
                    предварительно
                  </span>
                </span>
                <StatusPill :tone="statusOf(student).tone" class="whitespace-nowrap">{{
                  statusOf(student).label
                }}</StatusPill>
                <span
                  v-if="student.pending_renewal"
                  class="mt-1 block text-theme-xs text-gray-600 dark:text-gray-400"
                >
                  Продление ждёт оплаты
                </span>
              </td>
              <td :class="[td, 'w-[18%]']">
                <div class="flex items-center justify-end gap-2">
                  <button
                    v-if="archivedMode"
                    type="button"
                    :class="[buttonSecondary, buttonSize.sm]"
                    :disabled="isSaving(student)"
                    @click="setArchived(student, false)"
                  >
                    <ArchiveRestore class="h-3.5 w-3.5" aria-hidden="true" />
                    Восстановить
                  </button>
                  <button
                    v-else-if="sportOf(student) && unpaidOf(student)"
                    type="button"
                    :class="[buttonPrimary, buttonSize.sm]"
                    @click="openDialog('pay', student)"
                  >
                    <Banknote class="h-3.5 w-3.5" aria-hidden="true" />
                    Внести оплату
                  </button>
                  <button
                    v-else-if="sportOf(student)"
                    type="button"
                    :class="[
                      needsSubscription(student) ? buttonPrimary : buttonSecondary,
                      buttonSize.sm,
                    ]"
                    @click="openDialog('create', student)"
                  >
                    <UserPlus class="h-3.5 w-3.5" aria-hidden="true" />
                    Оформить
                  </button>
                  <DropdownMenu
                    :menu-items="menuFor(student)"
                    :button-class="[buttonSecondary, buttonSize.sm].join(' ')"
                    :menu-class="MENU_CLASS"
                    :item-class="MENU_ITEM_CLASS"
                  >
                    <template #icon>
                      <LoaderCircle
                        v-if="isSaving(student)"
                        class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      <EllipsisVertical v-else class="h-3.5 w-3.5" aria-hidden="true" />
                      <span class="sr-only">Ещё действия: {{ student.name }}</span>
                    </template>
                  </DropdownMenu>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        <ul class="divide-y divide-gray-100 dark:divide-gray-800/70 lg:hidden">
          <li
            v-for="student in filtered"
            :key="student.id"
            class="px-5 py-4 sm:px-6"
            :class="rowClass(student)"
          >
            <div class="flex items-start justify-between gap-3">
              <button
                type="button"
                class="focus-ring min-w-0 rounded-lg text-left"
                :disabled="!sportOf(student)"
                @click="openDialog('card', student)"
              >
                <PersonCell
                  :name="student.name"
                  :age="student.age"
                  :birthdate="student.birthdate"
                />
              </button>
              <StatusPill :tone="statusOf(student).tone" class="shrink-0">
                {{ statusOf(student).label }}
              </StatusPill>
            </div>

            <div class="mt-3">
              <ContactActions
                :phone="phoneOf(student)"
                :handoff="handoffFor(phoneOf(student))"
                :handoff-pending="handoffPending(phoneOf(student))"
                :can-handoff="canHandoff"
                @handoff="toggleHandoff(phoneOf(student))"
              />
            </div>

            <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-1.5">
                <StatusPill v-if="groupNameOf(student)" tone="neutral">
                  {{ groupNameOf(student) }}
                </StatusPill>
                <span v-else class="text-theme-xs text-gray-600 dark:text-gray-400">
                  Группа не назначена
                </span>
                <StatusPill v-if="showAllSports && sportOf(student)" tone="info">
                  {{ SPORTS[sportOf(student)!].label }}
                </StatusPill>
              </div>
              <span
                v-if="subscriptionOf(student)"
                class="text-theme-xs tabular-nums text-gray-700 dark:text-gray-300"
              >
                Абонемент до {{ formatDay(subscriptionOf(student)!.end_date)
                }}{{ awaitsPayment(student) ? ' (предварительно)' : ''
                }}<template v-if="student.pending_renewal">, продление ждёт оплаты</template>
              </span>
            </div>
            <div class="mt-3">
              <div class="flex items-center gap-2">
                <button
                  v-if="archivedMode"
                  type="button"
                  :class="[buttonSecondary, buttonSize.sm]"
                  :disabled="isSaving(student)"
                  @click="setArchived(student, false)"
                >
                  <ArchiveRestore class="h-3.5 w-3.5" aria-hidden="true" />
                  Восстановить
                </button>
                <button
                  v-else-if="sportOf(student) && unpaidOf(student)"
                  type="button"
                  :class="[buttonPrimary, buttonSize.sm]"
                  @click="openDialog('pay', student)"
                >
                  <Banknote class="h-3.5 w-3.5" aria-hidden="true" />
                  Внести оплату
                </button>
                <button
                  v-else-if="sportOf(student)"
                  type="button"
                  :class="[
                    needsSubscription(student) ? buttonPrimary : buttonSecondary,
                    buttonSize.sm,
                  ]"
                  @click="openDialog('create', student)"
                >
                  <UserPlus class="h-3.5 w-3.5" aria-hidden="true" />
                  Оформить
                </button>
                <DropdownMenu
                  :menu-items="menuFor(student)"
                  :button-class="[buttonSecondary, buttonSize.sm].join(' ')"
                  :menu-class="MENU_CLASS"
                  :item-class="MENU_ITEM_CLASS"
                >
                  <template #icon>
                    <LoaderCircle
                      v-if="isSaving(student)"
                      class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    <EllipsisVertical v-else class="h-3.5 w-3.5" aria-hidden="true" />
                    <span class="sr-only">Ещё действия: {{ student.name }}</span>
                  </template>
                </DropdownMenu>
              </div>
            </div>
          </li>
        </ul>
      </StateBlock>
    </section>

    <p class="mt-4 flex items-start gap-2 text-theme-xs text-gray-600 dark:text-gray-400">
      <Users class="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Список формируется из пробных заявок бота: ребёнок попадает сюда после первого занятия.
    </p>

    <Modal v-if="createOpen" :fullScreenBackdrop="true" @close="closeCreate">
      <template #body>
        <form
          class="relative z-10 max-h-full w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-theme-xl dark:bg-gray-900 sm:p-6"
          novalidate
          @submit.prevent="saveCreate"
        >
          <div class="mb-5 flex items-start justify-between gap-3">
            <div>
              <h2 class="text-lg font-bold text-gray-900 dark:text-white">Добавить ученика</h2>
            </div>
            <button type="button" :class="[buttonGhost, buttonSize.sm]" @click="closeCreate">
              <X class="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <div class="sm:col-span-2">
              <label :class="labelClass" for="academy-user-name">Имя ученика</label>
              <input
                id="academy-user-name"
                v-model="createForm.name"
                type="text"
                autocomplete="name"
                :class="input"
              />
            </div>

            <div>
              <label :class="labelClass" for="academy-user-birth-year">Год рождения</label>
              <input
                id="academy-user-birth-year"
                v-model="createForm.birthYear"
                type="number"
                inputmode="numeric"
                min="2000"
                max="2030"
                :class="input"
              />
            </div>

            <div>
              <label :class="labelClass" for="academy-user-phone">Телефон родителя</label>
              <input
                id="academy-user-phone"
                v-model="createForm.parentPhone"
                type="tel"
                autocomplete="tel"
                :class="input"
              />
            </div>

            <div v-if="!showAllSports" class="sm:col-span-2">
              <label :class="labelClass" for="academy-user-group">Группа</label>
              <div class="relative">
                <select id="academy-user-group" v-model="createForm.groupId" :class="select">
                  <option value="" :disabled="!canViewAllSports">
                    {{ canViewAllSports ? 'Без группы' : 'Выберите группу' }}
                  </option>
                  <option
                    v-for="group in currentSportGroupOptions"
                    :key="group.id"
                    :value="String(group.id)"
                  >
                    {{ group.name }}
                  </option>
                </select>
                <ChevronDownIcon
                  class="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
                />
              </div>
            </div>
            <p v-else class="sm:col-span-2 text-theme-xs text-gray-600 dark:text-gray-400">
              Группу назначите отдельным действием после создания — так же, как и перевод между
              футболом и боксом.
            </p>

            <div>
              <label :class="labelClass" for="academy-user-experience">Опыт</label>
              <div class="relative">
                <select
                  id="academy-user-experience"
                  v-model="createForm.experience"
                  :class="select"
                >
                  <option value="">Не указан</option>
                  <option value="Beginner">Начинающий</option>
                  <option value="Intermediate">Средний</option>
                  <option value="Advanced">Продвинутый</option>
                </select>
                <ChevronDownIcon
                  class="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
                />
              </div>
            </div>

            <div>
              <label :class="labelClass" for="academy-user-school-shift">Смена</label>
              <div class="relative">
                <select
                  id="academy-user-school-shift"
                  v-model="createForm.schoolShift"
                  :class="select"
                >
                  <option value="">Не указана</option>
                  <option value="morning">Утро</option>
                  <option value="afternoon">День</option>
                </select>
                <ChevronDownIcon
                  class="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
                />
              </div>
            </div>
          </div>

          <p
            v-if="createError"
            class="mt-4 text-theme-sm text-error-700 dark:text-error-400"
            role="alert"
          >
            {{ createError }}
          </p>

          <div class="mt-6 flex justify-end gap-2">
            <button
              type="button"
              :class="[buttonSecondary, buttonSize.sm]"
              :disabled="createSaving"
              @click="closeCreate"
            >
              Отмена
            </button>
            <button
              type="button"
              :class="[buttonPrimary, buttonSize.sm]"
              :disabled="createSaving"
              @click="saveCreate"
            >
              <LoaderCircle
                v-if="createSaving"
                class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              Создать
            </button>
          </div>
        </form>
      </template>
    </Modal>

    <Modal v-if="editingStudent" :fullScreenBackdrop="true" @close="closeEdit">
      <template #body>
        <form
          class="relative z-10 max-h-full w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-theme-xl dark:bg-gray-900 sm:p-6"
          novalidate
          @submit.prevent="saveEdit"
        >
          <div class="mb-5 flex items-start justify-between gap-3">
            <div>
              <h2 class="text-lg font-bold text-gray-900 dark:text-white">Изменить ученика</h2>
              <p class="mt-1 text-theme-sm text-gray-600 dark:text-gray-400">
                Имя и телефон родителя изменятся у всех его детей.
              </p>
            </div>
            <button type="button" :class="[buttonGhost, buttonSize.sm]" @click="closeEdit">
              <X class="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <div class="sm:col-span-2">
              <label :class="labelClass" for="edit-academy-user-name">Имя ученика</label>
              <input
                id="edit-academy-user-name"
                v-model="editForm.name"
                type="text"
                :class="input"
              />
            </div>

            <div>
              <label :class="labelClass" for="edit-academy-user-birth-year">Год рождения</label>
              <input
                id="edit-academy-user-birth-year"
                v-model="editForm.birthYear"
                type="number"
                inputmode="numeric"
                min="2000"
                max="2030"
                :disabled="Boolean(editForm.birthDate)"
                :class="input"
              />
            </div>

            <div>
              <label :class="labelClass" for="edit-academy-user-birth-date">Дата рождения</label>
              <input
                id="edit-academy-user-birth-date"
                v-model="editForm.birthDate"
                type="date"
                :class="input"
              />
            </div>

            <div>
              <label :class="labelClass" for="edit-academy-user-parent">ФИО родителя</label>
              <input
                id="edit-academy-user-parent"
                v-model="editForm.parentName"
                type="text"
                :class="input"
              />
            </div>

            <div>
              <label :class="labelClass" for="edit-academy-user-phone">Телефон родителя</label>
              <input
                id="edit-academy-user-phone"
                v-model="editForm.parentPhone"
                type="tel"
                :class="input"
              />
            </div>

            <div>
              <label :class="labelClass" for="edit-academy-user-trials">Пробных</label>
              <input
                id="edit-academy-user-trials"
                v-model="editForm.totalTrials"
                type="number"
                inputmode="numeric"
                min="0"
                :class="input"
              />
            </div>

            <div>
              <label :class="labelClass" for="edit-academy-user-experience">Опыт</label>
              <div class="relative">
                <select
                  id="edit-academy-user-experience"
                  v-model="editForm.experience"
                  :class="select"
                >
                  <option value="">Не указан</option>
                  <option value="Beginner">Начинающий</option>
                  <option value="Intermediate">Средний</option>
                  <option value="Advanced">Продвинутый</option>
                </select>
                <ChevronDownIcon
                  class="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
                />
              </div>
            </div>

            <div>
              <label :class="labelClass" for="edit-academy-user-school-shift">Смена</label>
              <div class="relative">
                <select
                  id="edit-academy-user-school-shift"
                  v-model="editForm.schoolShift"
                  :class="select"
                >
                  <option value="">Не указана</option>
                  <option value="morning">Утро</option>
                  <option value="afternoon">День</option>
                </select>
                <ChevronDownIcon
                  class="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
                />
              </div>
            </div>
          </div>

          <p
            v-if="editError"
            class="mt-4 text-theme-sm text-error-700 dark:text-error-400"
            role="alert"
          >
            {{ editError }}
          </p>

          <div class="mt-6 flex justify-end gap-2">
            <button
              type="button"
              :class="[buttonSecondary, buttonSize.sm]"
              :disabled="editSaving"
              @click="closeEdit"
            >
              Отмена
            </button>
            <button type="submit" :class="[buttonPrimary, buttonSize.sm]" :disabled="editSaving">
              <LoaderCircle
                v-if="editSaving"
                class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              Сохранить
            </button>
          </div>
        </form>
      </template>
    </Modal>

    <Modal v-if="assigningStudent" :fullScreenBackdrop="true" @close="closeGroupAssign">
      <template #body>
        <form
          class="relative z-10 w-full max-w-xl rounded-2xl bg-white p-5 shadow-theme-xl dark:bg-gray-900 sm:p-6"
          @submit.prevent="assignToGroup"
        >
          <div class="mb-5 flex items-start justify-between gap-3">
            <div>
              <h2 class="text-lg font-bold text-gray-900 dark:text-white">Назначить группу</h2>
              <p class="mt-1 text-theme-sm text-gray-600 dark:text-gray-400">
                {{ assigningStudent.name }}
              </p>
            </div>
            <button type="button" :class="[buttonGhost, buttonSize.sm]" @click="closeGroupAssign">
              <X class="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div
            v-if="showAllSports"
            role="tablist"
            aria-label="Вид спорта"
            class="mb-4 inline-flex w-fit gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1 dark:border-gray-800 dark:bg-white/[0.04]"
          >
            <button
              v-for="s in SPORT_KEYS"
              :key="s"
              type="button"
              role="tab"
              :aria-selected="assigningSport === s"
              :class="tabClass(assigningSport === s)"
              @click="selectAssignSport(s)"
            >
              {{ SPORTS[s].label }}
            </button>
          </div>
          <p v-if="showAllSports" class="mb-3 text-theme-xs text-gray-600 dark:text-gray-400">
            Если ребёнок уже занят в другом виде спорта, назначение сюда создаст отдельную запись
            для {{ SPORTS[assigningSport].genitive }} — так же, как в футболе и боксе одновременно.
          </p>

          <div class="relative mb-4">
            <Search
              class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
              aria-hidden="true"
            />
            <input
              v-model="groupQuery"
              type="search"
              placeholder="Поиск группы"
              :class="[inputSm, 'pl-9']"
            />
          </div>

          <div
            class="max-h-72 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-800"
          >
            <label
              v-for="group in assignGroupOptions"
              :key="group.id"
              class="flex cursor-pointer items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 last:border-0 dark:border-gray-800"
            >
              <span class="min-w-0">
                <span
                  class="block truncate text-theme-sm font-medium text-gray-900 dark:text-white"
                >
                  {{ group.name }}
                </span>
                <span
                  class="mt-1 block text-theme-xs"
                  :class="
                    group.active === false
                      ? 'text-warning-700 dark:text-warning-300'
                      : 'text-gray-600 dark:text-gray-400'
                  "
                >
                  {{ group.active === false ? 'Отключена' : 'Активна' }}
                </span>
              </span>
              <input
                v-model="assigningGroupId"
                type="radio"
                name="student-group-assignment"
                :value="String(group.id)"
                class="h-4 w-4 border-gray-300 text-pitch-600 focus:ring-pitch-500"
              />
            </label>
            <p
              v-if="!assignGroupOptions.length"
              class="px-4 py-8 text-center text-theme-sm text-gray-600 dark:text-gray-400"
            >
              Группы не найдены.
            </p>
          </div>

          <p
            v-if="groupAssignError"
            class="mt-4 text-theme-sm text-error-700 dark:text-error-400"
            role="alert"
          >
            {{ groupAssignError }}
          </p>

          <div class="mt-6 flex justify-end gap-2">
            <button
              type="button"
              :class="[buttonSecondary, buttonSize.sm]"
              :disabled="groupAssigning"
              @click="closeGroupAssign"
            >
              Отмена
            </button>
            <button
              type="submit"
              :class="[buttonPrimary, buttonSize.sm]"
              :disabled="groupAssigning"
            >
              <LoaderCircle
                v-if="groupAssigning"
                class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              Сохранить
            </button>
          </div>
        </form>
      </template>
    </Modal>

    <template v-if="dialog">
      <StudentCardModal
        v-if="dialog.kind === 'card'"
        :sport="dialog.sport"
        :student="dialog.student"
        :group-name="groupNameOf(dialog.student)"
        @close="dialog = null"
      />
      <SubscriptionCreateModal
        v-else-if="dialog.kind === 'create'"
        :sport="dialog.sport"
        :student-id="dialog.student.id"
        :student-name="dialog.student.name"
        :group-id="Number(dialog.student.assigned_group_id) || null"
        @close="dialog = null"
        @created="finishDialog"
      />
      <PaymentReceiveModal
        v-else-if="dialog.kind === 'pay' && unpaidOf(dialog.student)"
        :sport="dialog.sport"
        :subscription-id="unpaidOf(dialog.student)!.id"
        :student-name="dialog.student.name"
        :amount="unpaidOf(dialog.student)!.final_price"
        :payment-method="unpaidOf(dialog.student)!.payment_method"
        @close="dialog = null"
        @done="onPaid"
        @stale="onPaymentStale"
      />
      <StudentDeleteModal
        v-else-if="dialog.kind === 'delete'"
        :sport="dialog.sport"
        :student-id="dialog.student.id"
        :student-name="dialog.student.name"
        :archived="archivedMode"
        @close="dialog = null"
        @done="finishDialog"
      />
      <SubscriptionActionModal
        v-else-if="dialog.kind !== 'pay' && dialog.student.current_subscription"
        :sport="dialog.sport"
        :subscription-id="dialog.student.current_subscription.id"
        :start-date="dialog.student.current_subscription.start_date"
        :end-date="dialog.student.current_subscription.end_date"
        :student-name="dialog.student.name"
        :action="dialog.kind"
        @close="dialog = null"
        @done="finishDialog"
      />
    </template>
  </AdminLayout>
</template>
