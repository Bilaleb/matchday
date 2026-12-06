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
    forYou: 'For you',
    forYouHint: 'Matched to your profile',
    leaderboard: 'Season leaderboard',
    venues: 'Pitches for hire',
    notifications: 'Notifications',
    inviteFriends: 'Invite friends',
    availability: 'Availability',
    needSub: 'Last-minute sub',
    resultStats: 'Result & stats',
    balanceTeams: 'Skill-balanced teams',
    yourMatches: 'Your matches',
    spotsLeft: 'spots left',
    openPoll: 'Open poll',
    weeklyMatch: 'Create the weekly match',
    claim: 'Claim',
    requestSlot: 'Request slot',
    send: 'Send',
    cancel: 'Cancel',
    save: 'Save',
  },
  fr: {
    explore: 'Explorer',
    create: 'Créer',
    chats: 'Discussions',
    profile: 'Profil',
    language: 'Langue',
    enableNotifications: 'Activer les notifications',
    forYou: 'Pour vous',
    forYouHint: 'Selon votre profil',
    leaderboard: 'Classement de la saison',
    venues: 'Terrains à louer',
    notifications: 'Notifications',
    inviteFriends: 'Invitez vos amis',
    availability: 'Disponibilités',
    needSub: 'Remplaçant de dernière minute',
    resultStats: 'Résultat et statistiques',
    balanceTeams: 'Équipes équilibrées par niveau',
    yourMatches: 'Vos matchs',
    spotsLeft: 'places restantes',
    openPoll: 'Ouvrir un sondage',
    weeklyMatch: 'Créer le match hebdomadaire',
    claim: 'Prendre',
    requestSlot: 'Demander ce créneau',
    send: 'Envoyer',
    cancel: 'Annuler',
    save: 'Enregistrer',
  },
  ar: {
    explore: 'استكشاف',
    create: 'إنشاء',
    chats: 'دردشات',
    profile: 'الملف',
    language: 'اللغة',
    enableNotifications: 'تفعيل الإشعارات',
    forYou: 'مقترح لك',
    forYouHint: 'حسب ملفك الشخصي',
    leaderboard: 'ترتيب الموسم',
    venues: 'ملاعب للإيجار',
    notifications: 'الإشعارات',
    inviteFriends: 'ادعُ أصدقاءك',
    availability: 'التوفر',
    needSub: 'بديل في اللحظة الأخيرة',
    resultStats: 'النتيجة والإحصائيات',
    balanceTeams: 'فرق متوازنة بالمستوى',
    yourMatches: 'مبارياتك',
    spotsLeft: 'أماكن متبقية',
    openPoll: 'افتح استطلاعًا',
    weeklyMatch: 'أنشئ مباراة الأسبوع',
    claim: 'احجز',
    requestSlot: 'اطلب الموعد',
    send: 'إرسال',
    cancel: 'إلغاء',
    save: 'حفظ',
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