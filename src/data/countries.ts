export interface CountryDialCode {
  name: string;
  iso: string;
  dialCode: string;
  flag: string;
}

export const COUNTRY_DIAL_CODES: CountryDialCode[] = [
  { name: 'Nepal', iso: 'NP', dialCode: '+977', flag: '🇳🇵' },
  { name: 'India', iso: 'IN', dialCode: '+91', flag: '🇮🇳' },
  { name: 'United Arab Emirates', iso: 'AE', dialCode: '+971', flag: '🇦🇪' },
  { name: 'Qatar', iso: 'QA', dialCode: '+974', flag: '🇶🇦' },
  { name: 'Saudi Arabia', iso: 'SA', dialCode: '+966', flag: '🇸🇦' },
  { name: 'Malaysia', iso: 'MY', dialCode: '+60', flag: '🇲🇾' },
  { name: 'Kuwait', iso: 'KW', dialCode: '+965', flag: '🇰🇼' },
  { name: 'Bahrain', iso: 'BH', dialCode: '+973', flag: '🇧🇭' },
  { name: 'Oman', iso: 'OM', dialCode: '+968', flag: '🇴🇲' },
  { name: 'United Kingdom', iso: 'GB', dialCode: '+44', flag: '🇬🇧' },
  { name: 'United States', iso: 'US', dialCode: '+1', flag: '🇺🇸' },
  { name: 'Australia', iso: 'AU', dialCode: '+61', flag: '🇦🇺' },
  { name: 'Canada', iso: 'CA', dialCode: '+1', flag: '🇨🇦' },
  { name: 'Japan', iso: 'JP', dialCode: '+81', flag: '🇯🇵' },
  { name: 'South Korea', iso: 'KR', dialCode: '+82', flag: '🇰🇷' },
  { name: 'Singapore', iso: 'SG', dialCode: '+65', flag: '🇸🇬' },
  { name: 'Bangladesh', iso: 'BD', dialCode: '+880', flag: '🇧🇩' },
  { name: 'Pakistan', iso: 'PK', dialCode: '+92', flag: '🇵🇰' },
  { name: 'Sri Lanka', iso: 'LK', dialCode: '+94', flag: '🇱🇰' },
  { name: 'Germany', iso: 'DE', dialCode: '+49', flag: '🇩🇪' },
  { name: 'France', iso: 'FR', dialCode: '+33', flag: '🇫🇷' },
  { name: 'Portugal', iso: 'PT', dialCode: '+351', flag: '🇵🇹' },
  { name: 'Spain', iso: 'ES', dialCode: '+34', flag: '🇪🇸' },
  { name: 'Thailand', iso: 'TH', dialCode: '+66', flag: '🇹🇭' },
  { name: 'Philippines', iso: 'PH', dialCode: '+63', flag: '🇵🇭' },
  { name: 'Indonesia', iso: 'ID', dialCode: '+62', flag: '🇮🇩' },
  { name: 'Hong Kong', iso: 'HK', dialCode: '+852', flag: '🇭🇰' },
  { name: 'Israel', iso: 'IL', dialCode: '+972', flag: '🇮🇱' },
  { name: 'New Zealand', iso: 'NZ', dialCode: '+64', flag: '🇳🇿' },
];
