"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import ne from "@/messages/ne.json";
import en from "@/messages/en.json";
import { defaultLocale, localeStorageKey, type Locale } from "@/lib/i18n/config";

type I18nContextValue = {
  locale: Locale;
  messages: typeof ne;
  setLocale: (locale: Locale) => void;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  children,
  initialLocale = defaultLocale,
}: {
  children: React.ReactNode;
  initialLocale?: Locale;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = (nextLocale: Locale) => {
    setLocaleState(nextLocale);
  };

  useEffect(() => {
    window.localStorage.setItem(localeStorageKey, locale);
    document.cookie = `${localeStorageKey}=${locale}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = locale;
  }, [locale]);

  const messages = locale === "en" ? en : ne;
  const value = useMemo(() => ({ locale, messages, setLocale }), [locale, messages]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider");
  return context;
}
