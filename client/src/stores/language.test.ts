import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { authApi } from '@/api/auth'
import i18n from '@/locales'
import { catalogs, type MessageSchema } from '@/locales/catalogs'
import enUS from '@/locales/en_US.json'
import ptBR from '@/locales/pt_BR.json'
import type { SupportedLocale } from '@/locales/languages'
import type { SessionResponse } from '@/types'
import { useAuthStore } from './auth'
import { useLanguageStore } from './language'

const showError = vi.hoisted(() => vi.fn<(title: string, detail: string) => void>())

vi.mock('@/api/auth')
vi.mock('@/composables/useNotification', () => ({
  useNotification: () => ({ showError }),
}))
vi.mock('@/router', () => ({
  default: { currentRoute: { value: {} }, replace: vi.fn<() => Promise<void>>() },
}))

const STORAGE_KEY = 'webbudget.language'

const session: SessionResponse = {
  name: 'Ana',
  email: 'ana@example.com',
  status: 'APPROVED',
  language: 'PT_BR',
  dueDateNotices: true,
  hasPassword: true,
  googleLinked: false,
  totpEnabled: false,
  totpRequired: false,
  demoModeEnabled: false,
  gravatarEnabled: true,
  roles: [],
}

function browserLanguages(languages: readonly string[] | undefined, language = 'pt-BR') {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages as string[])
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language)
}

describe('language store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('starts in the preferred language of the browser when nothing was chosen', () => {
    browserLanguages(['fr-FR', 'en-GB'])

    const language = useLanguageStore()

    expect(language.locale).toBe('en-US')
    expect(i18n.global.locale.value).toBe('en-US')
    expect(document.documentElement.lang).toBe('en-US')
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('falls back to Portuguese when the browser prefers nothing supported', () => {
    browserLanguages(['fr-FR'])

    expect(useLanguageStore().locale).toBe('pt-BR')
  })

  it('reads the single browser language when the list of languages is missing', () => {
    browserLanguages(undefined, 'en-US')

    expect(useLanguageStore().locale).toBe('en-US')
  })

  it('prefers what was chosen before to the browser', () => {
    browserLanguages(['en-US'])
    localStorage.setItem(STORAGE_KEY, 'pt-BR')

    expect(useLanguageStore().locale).toBe('pt-BR')
  })

  it('ignores a stored value that is not a supported locale', () => {
    browserLanguages(['en-US'])
    localStorage.setItem(STORAGE_KEY, 'fr-FR')

    expect(useLanguageStore().locale).toBe('en-US')
  })

  it('starts from the browser when the storage cannot be read', () => {
    browserLanguages(['en-US'])
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    expect(useLanguageStore().locale).toBe('en-US')
  })

  it('switches the whole app and remembers the choice without a session', async () => {
    const language = useLanguageStore()

    await language.select('en-US')

    expect(language.locale).toBe('en-US')
    expect(i18n.global.t('form.save')).toBe('Save')
    expect(document.documentElement.lang).toBe('en-US')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('en-US')
    expect(authApi.changeLanguage).not.toHaveBeenCalled()
  })

  it('still switches when the choice cannot be stored', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const language = useLanguageStore()

    await language.select('en-US')

    expect(language.locale).toBe('en-US')
  })

  it('follows the language of the profile when the session opens', async () => {
    const language = useLanguageStore()
    const auth = useAuthStore()

    auth.session = { ...session, language: 'EN_US' }
    await nextTick()

    expect(language.locale).toBe('en-US')
    expect(i18n.global.locale.value).toBe('en-US')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('en-US')
  })

  it('starts in the language of the profile when the session is already there', () => {
    setActivePinia(createPinia())
    useAuthStore().session = { ...session, language: 'EN_US' }

    expect(useLanguageStore().locale).toBe('en-US')
  })

  it('keeps the current language when the profile has one the client does not know', async () => {
    const language = useLanguageStore()
    const auth = useAuthStore()

    auth.session = { ...session, language: 'FR_FR' as never }
    await nextTick()

    expect(language.locale).toBe('pt-BR')
  })

  it('keeps the language of the profile after the session ends', async () => {
    const language = useLanguageStore()
    const auth = useAuthStore()
    auth.session = { ...session, language: 'EN_US' }
    await nextTick()

    auth.session = null
    await nextTick()

    expect(language.locale).toBe('en-US')
  })

  it('saves the choice in the profile and only then switches, with a session', async () => {
    vi.mocked(authApi.changeLanguage).mockResolvedValue({ ...session, language: 'EN_US' })
    const language = useLanguageStore()
    const auth = useAuthStore()
    auth.session = session

    const selecting = language.select('en-US')
    expect(language.locale).toBe('pt-BR')
    await selecting
    await nextTick()

    expect(authApi.changeLanguage).toHaveBeenCalledWith('EN_US')
    expect(auth.session?.language).toBe('EN_US')
    expect(language.locale).toBe('en-US')
    expect(i18n.global.locale.value).toBe('en-US')
  })

  it('does not switch when the profile cannot be saved', async () => {
    vi.mocked(authApi.changeLanguage).mockRejectedValue(new Error('offline'))
    const language = useLanguageStore()
    const auth = useAuthStore()
    auth.session = session

    await expect(language.select('en-US')).rejects.toThrow('offline')

    expect(language.locale).toBe('pt-BR')
    expect(auth.session.language).toBe('PT_BR')
  })

  it('saves in the profile for a pending account too', async () => {
    vi.mocked(authApi.changeLanguage).mockResolvedValue({
      ...session,
      status: 'PENDING',
      language: 'EN_US',
    })
    const language = useLanguageStore()
    useAuthStore().session = { ...session, status: 'PENDING' }

    await language.select('en-US')

    expect(authApi.changeLanguage).toHaveBeenCalledWith('EN_US')
  })
})

describe('language store with catalogs still to be downloaded', () => {
  type Catalog = { default: MessageSchema }

  function unload(...locales: SupportedLocale[]) {
    for (const locale of locales) {
      i18n.global.setLocaleMessage(locale, {} as MessageSchema)
    }
  }

  function download(locale: SupportedLocale) {
    let finish: () => void = () => undefined
    let fail: () => void = () => undefined
    const messages = locale === 'pt-BR' ? ptBR : (enUS as MessageSchema)
    const catalog = new Promise<Catalog>((resolve, reject) => {
      finish = () => resolve({ default: messages })
      fail = () => reject(new TypeError('Failed to fetch dynamically imported module'))
    })
    const request = vi.spyOn(catalogs, locale).mockReturnValue(catalog)
    return { request, finish: () => finish(), fail: () => fail() }
  }

  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    i18n.global.setLocaleMessage('pt-BR', ptBR)
    i18n.global.setLocaleMessage('en-US', enUS as MessageSchema)
  })

  it('downloads only the catalog of the language it starts in', async () => {
    localStorage.setItem(STORAGE_KEY, 'en-US')
    unload('pt-BR', 'en-US')
    const english = download('en-US')
    const portuguese = download('pt-BR')

    const ready = useLanguageStore().ready()
    english.finish()
    await ready

    expect(i18n.global.t('form.save')).toBe('Save')
    expect(portuguese.request).not.toHaveBeenCalled()
  })

  it('starts in the other language when its own catalog cannot be downloaded', async () => {
    unload('pt-BR')
    const portuguese = download('pt-BR')

    const language = useLanguageStore()
    portuguese.fail()
    await language.ready()

    expect(language.locale).toBe('en-US')
    expect(i18n.global.t('form.save')).toBe('Save')
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('keeps the language of the profile when the first catalog fails after it', async () => {
    unload('pt-BR')
    const portuguese = download('pt-BR')
    const language = useLanguageStore()

    useAuthStore().session = { ...session, language: 'EN_US' }
    portuguese.fail()
    await language.ready()

    expect(language.locale).toBe('en-US')
  })

  it('does not start when no catalog can be downloaded', async () => {
    unload('pt-BR', 'en-US')
    const portuguese = download('pt-BR')
    const english = download('en-US')

    const ready = useLanguageStore().ready()
    portuguese.fail()
    english.fail()

    await expect(ready).rejects.toThrow('Failed to fetch')
  })

  it('switches only once the other catalog has arrived', async () => {
    unload('en-US')
    const english = download('en-US')
    const language = useLanguageStore()

    const selecting = language.select('en-US')
    expect(language.locale).toBe('pt-BR')
    expect(i18n.global.t('form.save')).toBe('Salvar')
    english.finish()
    await selecting

    expect(language.locale).toBe('en-US')
    expect(i18n.global.t('form.save')).toBe('Save')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('en-US')
  })

  it('keeps the last choice when an older download ends after it', async () => {
    unload('en-US')
    const english = download('en-US')
    const language = useLanguageStore()

    const older = language.select('en-US')
    await language.select('pt-BR')
    english.finish()
    await older

    expect(language.locale).toBe('pt-BR')
  })

  it('stays in the current language and says so when the catalog cannot be downloaded', async () => {
    unload('en-US')
    const english = download('en-US')
    const language = useLanguageStore()
    useAuthStore().session = session

    const selecting = language.select('en-US')
    english.fail()

    await expect(selecting).rejects.toThrow('Failed to fetch')
    expect(language.locale).toBe('pt-BR')
    expect(authApi.changeLanguage).not.toHaveBeenCalled()
    expect(showError).toHaveBeenCalledExactlyOnceWith(
      'error.connection-failure.title',
      'error.connection-failure.details',
    )
  })

  it('stays quiet about an older download that fails after a newer choice', async () => {
    unload('en-US')
    const english = download('en-US')
    const language = useLanguageStore()

    const older = language.select('en-US')
    await language.select('pt-BR')
    english.fail()

    await expect(older).rejects.toThrow('Failed to fetch')
    expect(showError).not.toHaveBeenCalled()
  })

  it('switches to the language of the profile when it is chosen after its download failed', async () => {
    unload('en-US')
    const english = download('en-US')
    const profile: SessionResponse = { ...session, language: 'EN_US' }
    vi.mocked(authApi.changeLanguage).mockResolvedValue(profile)
    const language = useLanguageStore()
    useAuthStore().session = profile
    english.fail()
    await language.ready()
    english.request.mockResolvedValue({ default: enUS as MessageSchema })

    await language.select('en-US')

    expect(language.locale).toBe('en-US')
  })

  it('leaves the profile alone when the session opens while the choice downloads', async () => {
    unload('en-US')
    const english = download('en-US')
    const language = useLanguageStore()

    const selecting = language.select('en-US')
    useAuthStore().session = session
    english.finish()
    await selecting

    expect(language.locale).toBe('pt-BR')
    expect(authApi.changeLanguage).not.toHaveBeenCalled()
  })

  it('ignores the catalog of a profile language that changed while it downloaded', async () => {
    unload('en-US')
    const english = download('en-US')
    const language = useLanguageStore()
    const auth = useAuthStore()

    auth.session = { ...session, language: 'EN_US' }
    const older = language.ready()
    auth.session = session
    english.finish()
    await older

    expect(language.locale).toBe('pt-BR')
  })

  it('waits for the catalog of the profile before the app goes on', async () => {
    unload('en-US')
    const english = download('en-US')
    const language = useLanguageStore()

    useAuthStore().session = { ...session, language: 'EN_US' }
    expect(language.locale).toBe('pt-BR')
    english.finish()
    await language.ready()

    expect(language.locale).toBe('en-US')
  })

  it('goes on in the current language when the catalog of the profile fails', async () => {
    unload('en-US')
    const english = download('en-US')
    const language = useLanguageStore()

    useAuthStore().session = { ...session, language: 'EN_US' }
    english.fail()
    await language.ready()

    expect(language.locale).toBe('pt-BR')
    expect(showError).toHaveBeenCalledOnce()
  })
})
