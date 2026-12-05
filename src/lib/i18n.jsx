import { createContext, useContext, useEffect, useState } from 'react'

const STORAGE_KEY = 'matchday.language'

const translations = {
  en: {
    explore: 'Explore',
    create: 'Create',
    chats: 'Chats',
    profile: 'Profile',
    language: 'Language',
    enableNotifications: 'Enable notifications',
  },
  fr: {
    explore: 'Explorer',
    create: 'Créer',
    chats: 'Discussions',
    profile: 'Profil',
    language: 'Langue',
    enableNotifications: 'Activer les notifications',
  },
  ar: {
    explore: 'استكشاف',
    create: 'إنشاء',
    chats: 'دردشات',
    profile: 'الملف',
    language: 'اللغة',
    enableNotifications: 'تفعيل الإشعارات',
  },
}

const LanguageContext = createContext(null)

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(() => localStorage.getItem(STORAGE_KEY) || 'en')

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, language)
    } catch {
      /* ignore */
    }
    document.documentElement.lang = language
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
  }, [language])

  const setLanguage = (next) => {
    if (translations[next]) setLanguageState(next)
  }

  const t = (key) => translations[language]?.[key] || translations.en?.[key] || key

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, languages: Object.keys(translations) }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  const context = useContext(LanguageContext)
  if (!context) return { language: 'en', setLanguage: () => {}, t: (key) => key, languages: ['en'] }
  return context
}