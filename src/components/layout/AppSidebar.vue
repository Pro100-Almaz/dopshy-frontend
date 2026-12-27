<template>
  <aside
    :class="[
      'fixed top-16 lg:top-0 left-0 flex flex-col px-5 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-900 h-[calc(100dvh-4rem)] lg:h-screen transition-all duration-300 ease-in-out z-99999 border-r border-gray-200',
      {
        'lg:w-[290px]': isExpanded || isMobileOpen || isHovered,
        'lg:w-[90px]': !isExpanded && !isHovered,
        'translate-x-0 w-[290px]': isMobileOpen,
        '-translate-x-full': !isMobileOpen,
        'lg:translate-x-0': true,
      },
    ]"
    @mouseenter="!isExpanded && (isHovered = true)"
    @mouseleave="isHovered = false"
  >
    <!-- Brand Logo -->
    <div :class="['py-8 flex', !isExpanded && !isHovered ? 'lg:justify-center' : 'justify-start']">
      <router-link to="/dashboard" aria-label="Dopsy Arena, на главную" class="flex items-center gap-2.5">
        <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-pitch-700">
          <svg
            class="h-4.5 w-4.5 text-white"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M12 2 2 7l10 5 10-5-10-5Z" />
            <path d="m2 17 10 5 10-5" />
            <path d="m2 12 10 5 10-5" />
          </svg>
        </div>
        <span
          v-if="isExpanded || isHovered || isMobileOpen"
          class="text-base font-bold tracking-wide text-gray-900 dark:text-white"
        >
          DOPSY ARENA
        </span>
      </router-link>
    </div>

    <div class="flex flex-1 min-h-0 flex-col overflow-y-auto duration-300 ease-linear no-scrollbar">
      <nav class="mb-6">
        <div class="flex flex-col gap-4">
          <div v-for="(menuGroup, groupIndex) in menuGroups" :key="groupIndex">
            <h2
              :class="[
                'mb-4 text-xs uppercase flex leading-[20px] text-gray-500 dark:text-gray-400',
                !isExpanded && !isHovered ? 'lg:justify-center' : 'justify-start',
              ]"
            >
              <template v-if="isExpanded || isHovered || isMobileOpen">
                {{ menuGroup.title }}
              </template>
              <HorizontalDots v-else />
            </h2>
            <ul class="flex flex-col gap-4">
              <li v-for="(item, index) in menuGroup.items" :key="item.name">
                <!-- Items with sub-items -->
                <button
                  v-if="item.subItems"
                  :aria-label="item.name"
                  @click="toggleSubmenu(groupIndex, index)"
                  :class="[
                    'menu-item group w-full',
                    {
                      'menu-item-active': isSubmenuOpen(groupIndex, index),
                      'menu-item-inactive': !isSubmenuOpen(groupIndex, index),
                    },
                    !isExpanded && !isHovered ? 'lg:justify-center' : 'lg:justify-start',
                  ]"
                >
                  <span
                    :class="[
                      isSubmenuOpen(groupIndex, index)
                        ? 'menu-item-icon-active'
                        : 'menu-item-icon-inactive',
                    ]"
                  >
                    <component :is="item.icon" :size="20" />
                  </span>
                  <span v-if="isExpanded || isHovered || isMobileOpen" class="menu-item-text">{{
                    item.name
                  }}</span>
                  <span
                    v-if="item.badge && (isExpanded || isHovered || isMobileOpen)"
                    class="ml-auto mr-2 rounded-full bg-pitch-50 px-2 py-0.5 text-[10px] font-bold uppercase text-pitch-700 dark:bg-pitch-500/15 dark:text-pitch-300"
                  >
                    {{ item.badge }}
                  </span>
                  <ChevronDownIcon
                    v-if="isExpanded || isHovered || isMobileOpen"
                    :class="[
                      'ml-auto w-5 h-5 transition-transform duration-200',
                      {
                        'rotate-180 text-pitch-600 dark:text-pitch-400': isSubmenuOpen(
                          groupIndex,
                          index,
                        ),
                      },
                    ]"
                  />
                </button>
                <!-- Direct link items -->
                <router-link
                  v-else-if="item.path"
                  :to="item.path"
                  :aria-label="item.name"
                  :class="[
                    'menu-item group',
                    {
                      'menu-item-active': isItemActive(item),
                      'menu-item-inactive': !isItemActive(item),
                    },
                  ]"
                >
                  <span
                    :class="[
                      isItemActive(item) ? 'menu-item-icon-active' : 'menu-item-icon-inactive',
                    ]"
                  >
                    <component :is="item.icon" :size="20" />
                  </span>
                  <span v-if="isExpanded || isHovered || isMobileOpen" class="menu-item-text">{{
                    item.name
                  }}</span>
                  <span
                    v-if="item.badge && (isExpanded || isHovered || isMobileOpen)"
                    class="ml-auto rounded-full bg-pitch-50 px-2 py-0.5 text-[10px] font-bold uppercase text-pitch-700 dark:bg-pitch-500/15 dark:text-pitch-300"
                  >
                    {{ item.badge }}
                  </span>
                </router-link>
                <!-- Submenu -->
                <transition
                  @enter="startTransition"
                  @after-enter="endTransition"
                  @before-leave="startTransition"
                  @after-leave="endTransition"
                >
                  <div
                    v-show="
                      isSubmenuOpen(groupIndex, index) && (isExpanded || isHovered || isMobileOpen)
                    "
                  >
                    <ul class="mt-2 space-y-1 ml-9">
                      <li v-for="subItem in item.subItems" :key="subItem.name">
                        <router-link
                          :to="subItem.path"
                          :class="[
                            'menu-dropdown-item',
                            {
                              'menu-dropdown-item-active': isActive(subItem.path),
                              'menu-dropdown-item-inactive': !isActive(subItem.path),
                            },
                          ]"
                        >
                          {{ subItem.name }}
                        </router-link>
                      </li>
                    </ul>
                  </div>
                </transition>
              </li>
            </ul>
          </div>
        </div>
      </nav>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'
import { useRoute } from 'vue-router'
import {
  LayoutDashboard,
  LayoutGrid,
  CalendarCheck,
  CalendarDays,
  BriefcaseBusiness,
  GraduationCap,
  History,
  Wallet,
  HardHat,
  Bot,
  FlaskConical,
  BarChart3,
  Gauge,
  Settings,
  PersonStanding,
  BadgePercent,
  Banknote,
} from 'lucide-vue-next'
import { ChevronDownIcon, HorizontalDots } from '@/icons'
import { useSidebar } from '@/composables/useSidebar'
import { SPORTS } from '@/services/academy'
import { fixedSportForRole, hasPermission, permittedAcademySports } from '@/services/rbac'
import { useAcademyStore } from '@/stores/academy'
import { useAuthStore } from '@/stores/auth'

interface MenuItem {
  icon: Component
  name: string
  path?: string
  badge?: string
  subItems?: { name: string; path: string }[]
  /**
   * Раздел академии живёт под двумя адресами (`/football/...` и `/boxing/...`).
   * Пункт остаётся активным при любом направлении — иначе переключение вида
   * спорта «гасит» подсветку текущего экрана.
   */
  matchSuffix?: string
}

interface MenuGroup {
  title: string
  items: MenuItem[]
}

const route = useRoute()
const { isExpanded, isMobileOpen, isHovered, openSubmenu } = useSidebar()
const academy = useAcademyStore()
const auth = useAuthStore()

/**
 * Раньше футбол и бокс были двумя одинаковыми разделами по три пункта. Теперь
 * один раздел «Академия» и переключатель направления внутри страниц: вдвое
 * короче список и невозможно случайно работать не с тем видом спорта.
 */
const menuGroups = computed<MenuGroup[]>(() => {
  const role = auth.role
  const allowedSports = permittedAcademySports(role)
  const fixedSport = fixedSportForRole(role)
  const sport =
    fixedSport ??
    (allowedSports.includes(academy.activeSport) ? academy.activeSport : allowedSports[0])
  const groups: MenuGroup[] = [
    {
      title: 'Меню',
      items: [{ icon: LayoutDashboard, name: 'Панель управления', path: '/dashboard' }],
    },
  ]

  if (hasPermission(role, 'arena')) {
    groups.push({
      title: 'Управление полями',
      items: [
        { icon: LayoutGrid, name: 'Создать бронь', path: '/field-slots' },
        { icon: CalendarCheck, name: 'Список броней', path: '/bookings' },
        { icon: BriefcaseBusiness, name: 'Контракты', path: '/contracts' },
        { icon: PersonStanding, name: 'Клиентская база', path: '/customers' },
        { icon: BadgePercent, name: 'Скидки', path: '/discounts' },
        ...(hasPermission(role, 'history')
          ? [{ icon: History, name: 'История действий', path: '/history' }]
          : []),
      ],
    })
  }

  if (sport && hasPermission(role, 'academy')) {
    groups.push({
      title: `Академия · ${SPORTS[sport].label}`,
      items: [
        { icon: Gauge, name: 'Сводка', path: `/${sport}`, matchSuffix: '' },
        {
          icon: CalendarDays,
          name: 'Группы и расписание',
          path: `/${sport}/groups`,
          matchSuffix: '/groups',
        },
        { icon: CalendarCheck, name: 'Пробные', path: `/${sport}/trials`, matchSuffix: '/trials' },
        {
          icon: GraduationCap,
          name: 'Ученики',
          path: `/${sport}/students`,
          matchSuffix: '/students',
        },
        {
          icon: PersonStanding,
          name: 'Клиентская база',
          path: `/${sport}/customers`,
          matchSuffix: '/customers',
        },
        {
          icon: BadgePercent,
          name: 'Абонементы',
          path: `/${sport}/subscriptions`,
          matchSuffix: '/subscriptions',
        },
        { icon: Banknote, name: 'Касса за день', path: `/${sport}/cash`, matchSuffix: '/cash' },
        ...(hasPermission(role, 'academyPayments')
          ? [
              {
                icon: Wallet,
                name: 'Платежи',
                path: `/${sport}/payments`,
                matchSuffix: '/payments',
              },
            ]
          : []),
        ...(hasPermission(role, 'botContent')
          ? [
              {
                icon: Bot,
                name: 'Контент бота',
                path: `/${sport}/bot-content`,
                matchSuffix: '/bot-content',
              },
            ]
          : []),
      ],
    })
  }

  const otherItems: MenuItem[] = [
    ...(hasPermission(role, 'agentTest')
      ? [{ icon: FlaskConical, name: 'Тест агента', path: '/agent-test' }]
      : []),
    ...(hasPermission(role, 'workers')
      ? [{ icon: HardHat, name: 'Сотрудники', path: '/staff' }]
      : []),
    ...(hasPermission(role, 'reports')
      ? [{ icon: BarChart3, name: 'Отчёты', path: '/reports' }]
      : []),
    ...(hasPermission(role, 'settings')
      ? [{ icon: Settings, name: 'Настройки', path: '/settings' }]
      : []),
  ]
  if (otherItems.length) {
    groups.push({
      title: 'Прочее',
      items: otherItems,
    })
  }

  return groups
})

const SPORT_PREFIXES = Object.keys(SPORTS).map((key) => `/${key}`)

/** Пункт активен на своём адресе — и на том же экране другого направления. */
function isItemActive(item: MenuItem): boolean {
  if (!item.path) return false
  if (route.path === item.path) return true
  if (item.matchSuffix === undefined) return false
  return SPORT_PREFIXES.some((prefix) => route.path === `${prefix}${item.matchSuffix}`)
}

const isActive = (path: string) => route.path === path

const toggleSubmenu = (groupIndex: number, itemIndex: number) => {
  const key = `${groupIndex}-${itemIndex}`
  openSubmenu.value = openSubmenu.value === key ? null : key
}

const isAnySubmenuRouteActive = computed(() => {
  return menuGroups.value.some((group) =>
    group.items.some(
      (item) => item.subItems && item.subItems.some((subItem) => isActive(subItem.path)),
    ),
  )
})

const isSubmenuOpen = (groupIndex: number, itemIndex: number) => {
  const key = `${groupIndex}-${itemIndex}`
  const item = menuGroups.value[groupIndex].items[itemIndex]
  return (
    openSubmenu.value === key ||
    (isAnySubmenuRouteActive.value && item.subItems?.some((subItem) => isActive(subItem.path)))
  )
}

const startTransition = (el: Element) => {
  const htmlEl = el as HTMLElement
  htmlEl.style.height = 'auto'
  const height = htmlEl.scrollHeight
  htmlEl.style.height = '0px'
  void htmlEl.offsetHeight // force reflow
  htmlEl.style.height = height + 'px'
}

const endTransition = (el: Element) => {
  ;(el as HTMLElement).style.height = ''
}
</script>
