import { createContext, useContext, useEffect, useState } from 'react'
import { dictionary } from './translations'

const STORAGE_KEY = 'matchday.language'
export const LANGUAGES = ['en', 'fr', 'ar']

export function normalizeCopy(value) {
  return String(value ?? '')
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

let currentLanguage = 'en'
try {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (LANGUAGES.includes(saved)) currentLanguage = saved
} catch {
  /* storage may be unavailable */
}

/**
 * Translate a piece of English UI copy. Unknown strings fall back to English,
 * so new copy never renders blank while a translation is being added.
 */
export function translate(text, language = currentLanguage) {
  if (!text) return text
  const entry = dictionary[normalizeCopy(text)]
  if (!entry) return text
  if (language === 'fr') return entry[0] || text
  if (language === 'ar') return entry[1] || text
  return text
}

// Usable outside React (for example inside event handlers) because the active
// language is mirrored here by the provider.
export function tr(text) {
  return translate(text, currentLanguage)
}

export function currentLocale() {
  return currentLanguage === 'ar' ? 'ar-MA' : currentLanguage === 'fr' ? 'fr-MA' : 'en-GB'
}

const LanguageContext = createContext(null)

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(currentLanguage)

  useEffect(() => {
    currentLanguage = language
    try {
      localStorage.setItem(STORAGE_KEY, language)
    } catch {
      /* ignore */
    }
    document.documentElement.lang = language
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
  }, [language])

  const setLanguage = (next) => {
    if (LANGUAGES.includes(next)) setLanguageState(next)
  }

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t: tr, languages: LANGUAGES }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  const context = useContext(LanguageContext)
  if (!context) {
    return { language: 'en', setLanguage: () => {}, t: tr, languages: LANGUAGES }
  }
  return context
}
