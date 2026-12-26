import type { RouteLocationMatched, RouteRecordRaw } from 'vue-router'

export const publicRoutes: RouteRecordRaw[] = [
  {
    path: '/login',
    component: () => import('@/components/layout/AuthLayout.vue'),
    meta: { public: true },
    children: [
      {
        path: '',
        name: 'login',
        meta: { title: 'login.title' },
        component: () => import('@/views/auth/LoginView.vue'),
      },
    ],
  },
  {
    path: '/pending-approval',
    component: () => import('@/components/layout/AuthLayout.vue'),
    meta: { public: true },
    children: [
      {
        path: '',
        name: 'pending-approval',
        meta: { title: 'pending-approval.title' },
        component: () => import('@/views/auth/PendingApprovalView.vue'),
      },
    ],
  },
  {
    path: '/auth',
    component: () => import('@/components/layout/AuthLayout.vue'),
    meta: { public: true },
    children: [
      {
        path: 'forgot-password',
        name: 'forgot-password',
        meta: { title: 'forgot-password.title' },
        component: () => import('@/views/auth/ForgotPasswordView.vue'),
      },
      {
        path: 'recover-password',
        name: 'recover-password',
        meta: { title: 'recover-password.title' },
        component: () => import('@/views/auth/RecoverPasswordView.vue'),
      },
      {
        path: 'account-activation',
        name: 'account-activation',
        meta: { title: 'account-activation.title' },
        component: () => import('@/views/auth/AccountActivationView.vue'),
      },
    ],
  },
  {
    path: '/error/forbidden',
    name: '403',
    meta: { public: true, title: 'error.forbidden.detail' },
    component: () => import('@/views/errors/ForbiddenView.vue'),
  },
  {
    path: '/error/not-found',
    name: '404',
    meta: { public: true, title: 'error.not-found.detail' },
    component: () => import('@/views/errors/NotFoundView.vue'),
  },
  {
    path: '/error/server-error',
    name: '500',
    meta: { public: true, title: 'error.server-error.detail' },
    component: () => import('@/views/errors/ServerErrorView.vue'),
  },
  {
    path: '/error/session-unavailable',
    name: 'session-unavailable',
    meta: { public: true, title: 'error.connection-failure.title' },
    component: () => import('@/views/errors/SessionUnavailableView.vue'),
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    meta: { public: true, title: 'error.not-found.detail' },
    component: () => import('@/views/errors/NotFoundView.vue'),
  },
]

export function isPublicRoute(route: { matched: RouteLocationMatched[] }): boolean {
  return route.matched.some((record) => record.meta.public === true)
}
