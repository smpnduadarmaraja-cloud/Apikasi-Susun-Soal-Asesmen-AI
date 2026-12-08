import { useState } from 'react';
import { SCHOOL_CREST_URL, SCHOOL_OFFICIAL } from '../constants';
import { SchoolSettings } from '../types';

interface KopSuratProps {
  settings: SchoolSettings;
  documentTitle: string;
  subtitle?: string;
  includeLogo?: boolean;
  compact?: boolean;
}

export function KopSurat({
  settings,
  documentTitle,
  subtitle,
  includeLogo = true,
  compact = false,
}: KopSuratProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="w-full text-center select-text">
      <div className={`exam-kop-border flex items-center justify-center gap-4 ${compact ? 'pb-2' : 'pb-3'}`}>
        {includeLogo && (
          <div className={`${compact ? 'w-14 h-14' : 'w-[72px] h-[72px]'} shrink-0 flex items-center justify-center`}>
            {!imgError ? (
              <img
                src={SCHOOL_CREST_URL}
                alt="Lambang SMP Negeri 2 Darmaraja"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="w-full h-full rounded-md border border-[#0B1F3A] bg-[#0B1F3A] text-[#D4AF5A] flex items-center justify-center font-display font-bold text-sm">
                SMPN 2
              </div>
            )}
          </div>
        )}
        <div className="flex-1 text-center">
          <div className={`${compact ? 'text-[10pt]' : 'text-[11.5pt]'} font-bold tracking-wide text-slate-900 leading-tight`}>
            {settings.governmentHeader || SCHOOL_OFFICIAL.governmentHeader}
          </div>
          <div className={`${compact ? 'text-[10pt]' : 'text-[11.5pt]'} font-bold tracking-wide text-slate-900 leading-tight`}>
            {settings.departmentHeader || SCHOOL_OFFICIAL.departmentHeader}
          </div>
          <div className={`${compact ? 'text-[13pt]' : 'text-[15.5pt]'} font-bold tracking-wide text-[#0B1F3A] leading-snug`}>
            {settings.schoolName || SCHOOL_OFFICIAL.schoolName}
          </div>
          <div className={`${compact ? 'text-[8pt]' : 'text-[9pt]'} italic text-slate-700 leading-tight mt-0.5`}>
            {settings.schoolAddress || SCHOOL_OFFICIAL.schoolAddress}
          </div>
        </div>
        {includeLogo && <div className={`${compact ? 'w-14' : 'w-[72px]'} shrink-0 hidden sm:block`} />}
      </div>

      <div className={`${compact ? 'mt-3 mb-2' : 'mt-4 mb-3'}`}>
        <div className={`${compact ? 'text-[11pt]' : 'text-[12.5pt]'} font-bold text-slate-900 uppercase tracking-wide`}>
          {documentTitle || 'ASESMEN SUMATIF AKHIR'}
        </div>
        {subtitle && (
          <div className="text-[10.5pt] font-bold text-[#1E40AF] uppercase mt-0.5">
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
}
