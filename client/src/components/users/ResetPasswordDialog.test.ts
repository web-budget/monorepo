import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ResetPasswordDialog from '@/components/users/ResetPasswordDialog.vue'
import { useUsersAdminStore } from '@/stores/usersAdmin'
import { problem, settle } from '@/test/crud'
import { deferred } from '@/test/deferred'
import { createTestPlugins } from '@/test/mounting'
import type { UserView } from '@/types'
import { installZodErrorMap } from '@/schemas/zodErrorMap'
import { isHandled } from '@/utils/handledErrors'

vi.mock('vue-sonner', () => ({ toast: { success: vi.fn<() => void>() } }))

const ann = { id: 'u-1', name: 'Ann' } as UserView
const bob = { id: 'u-2', name: 'Bob' } as UserView

async function resetting() {
  installZodErrorMap()
  const { plugins } = createTestPlugins()
  const wrapper = mount(ResetPasswordDialog, {
    props: { user: ann },
    attachTo: document.body,
    global: { plugins },
  })
  const late = deferred<void>()
  vi.mocked(useUsersAdminStore().updatePassword).mockReturnValue(late.promise)
  await settle()
  for (const name of ['password', 'confirmation']) {
    const input = document.body.querySelector<HTMLInputElement>(`[name="${name}"]`)!
    input.value = 'new-secret-1'
    input.dispatchEvent(new Event('input'))
  }
  document.body
    .querySelector('[role="dialog"] form')!
    .dispatchEvent(new Event('submit', { cancelable: true }))
  await settle()
  return { wrapper, late }
}

describe('ResetPasswordDialog late answers', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  it('does not close the dialog of another user', async () => {
    const { wrapper, late } = await resetting()
    await wrapper.setProps({ user: bob })

    late.resolve()
    await settle()

    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('hands the failure to the screen, under the name of the user', async () => {
    const { wrapper, late } = await resetting()
    await wrapper.setProps({ user: bob })

    late.reject(problem(500))
    await settle()

    expect(wrapper.emitted('failed')).toEqual([[[expect.stringMatching(/^Ann: /)]]])
    expect(document.body.querySelector('[data-slot="server-error"]')).toBeNull()
  })

  it('leaves the failure to the general notice after the screen is left', async () => {
    const { wrapper, late } = await resetting()
    const failure = problem(500)
    wrapper.unmount()

    late.reject(failure)
    await settle()

    expect(isHandled(failure)).toBe(false)
  })
})
