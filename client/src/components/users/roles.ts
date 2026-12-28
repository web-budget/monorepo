export const ROLE_ORDER = ['DASHBOARDS', 'FINANCIAL', 'REGISTRATION', 'ADMINISTRATION']

function rank(role: string): number {
  const position = ROLE_ORDER.indexOf(role)
  return position === -1 ? ROLE_ORDER.length : position
}

export function sortRoles(roles: string[]): string[] {
  return [...roles].sort((first, second) => rank(first) - rank(second))
}

export function roleChoices(translate: (key: string) => string, roles: string[]) {
  return sortRoles(roles).map((role) => ({
    value: role,
    label: translate(`users.role.${role.toLowerCase()}`),
    description: translate(`users.role-description.${role.toLowerCase()}`),
  }))
}
