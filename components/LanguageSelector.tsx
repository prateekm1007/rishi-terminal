'use client';

import { useState, useRef, useEffect } from 'react';
import { useLanguage } from '../lib/language';

const LANGUAGES = [
  { code: 'en', short: 'EN', name: 'English', nativeName: 'English' },
  { code: 'hi', short: 'HI', name: 'Hindi',   nativeName: 'हिंदी'  },
  { code: 'bn', short: 'BN', name: 'Bengali', nativeName: 'বাংলা'  },
  { code: 'mr', short: 'MR', name: 'Marathi', nativeName: 'मराठी'  },
  { code: 'te', short: 'TE', name: 'Telugu',  nativeName: 'తెలుగు' },
  { code: 'ta', short: 'TA', name: 'Tamil',   nativeName: 'தமிழ்'  },
] as const;

const INDIC_FONT_STACK =
  "'Noto Sans Devanagari', 'Noto Sans Bengali', 'Noto Sans Telugu', 'Noto Sans Tamil', 'Nirmala UI', 'Kohinoor Devanagari', 'Kohinoor Bengali', 'Kohinoor Telugu', 'Kohinoor Tamil', 'Vrinda', 'Latha', system-ui, sans-serif";

type LangCode = typeof LANGUAGES[number]['code'];

export function LanguageSelector() {
  const { locale, setLocale } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const cur = LANGUAGES.find(l => l.code === locale) || LANGUAGES[0];

  return (
    <div ref={dropdownRef} className="shell-lang" style={{ position: 'relative', fontFamily: 'Inter, sans-serif' }}>
      <button
        type="button"
        onClick={() => setIsOpen(v => !v)}
        aria-label={`Language: ${cur.name}`}
        aria-expanded={isOpen}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: '6px 8px',
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 8,
          color: 'var(--text-primary)',
          fontSize: 12,
          fontWeight: 700,
          cursor: 'pointer',
          minWidth: 52,
        }}
      >
        <span>{cur.short}</span>
        <span aria-hidden="true" style={{ fontSize: 9 }}>{isOpen ? '▲' : '▼'}</span>
      </button>

      {isOpen && (
        <div style={{
          position: 'fixed',
          top: 56,
          right: 20,
          width: 200,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 10,
          overflow: 'hidden',
          boxShadow: 'var(--shadow-card)',
          zIndex: 99999,
        }}>
          {LANGUAGES.map((lang, idx) => {
            const active = locale === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => { setLocale(lang.code as LangCode); setIsOpen(false); }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 14px',
                  background: active ? 'var(--accent-bg)' : 'transparent',
                  border: 'none',
                  borderBottom: idx < LANGUAGES.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                  color: 'var(--text-primary)',
                }}
              >
                <span style={{ fontWeight: 700, minWidth: 28 }}>{lang.short}</span>
                <span style={{ fontFamily: INDIC_FONT_STACK }}>{lang.nativeName}</span>
                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{lang.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
