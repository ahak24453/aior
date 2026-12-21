'use client';

import {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  type ReactNode,
  type FormEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Globe,
  CheckCircle2,
  X,
  Menu,
  Mail,
  Lock,
  User,
  Phone,
  Check,
  Loader2,
  ShoppingBag,
  Warehouse,
  TrendingUp,
  UserCheck,
  Receipt,
  ShieldCheck,
  ChevronDown,
  Eye,
  EyeOff,
  Users,
  ChevronRight,
  Compass,
  ChefHat,
  Moon,
  Sun,
  ArrowUp,
  Cookie,
  Plus,
  Minus,
  AlertCircle,
  ArrowLeft,
  LayoutDashboard,
  BarChart3,
  Building2,
  Tag,
  HelpCircle,
  LogIn,
  UserPlus,
  KeyRound,
  Coins,
  Timer,
  Store,
  CalendarCheck,
  UtensilsCrossed,
  MessageCircle,
} from 'lucide-react';

/* ============================================================
   SUPABASE (SAFE LAZY CLIENT)
   ============================================================ */
let cachedSupabase: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient | null {
  if (cachedSupabase) return cachedSupabase;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return null;
  }

  cachedSupabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return cachedSupabase;
}

/* ============================================================
   CONSTANTS & TRIAL HELPERS
   ============================================================ */
const TRIAL_DAYS = 14;
const PLATFORM_OWNER_PROFILE_ID = '2d23d212-3f06-4a6a-828e-dcd7a1f56948';
const FALLBACK_OWNER_WHATSAPP =
  process.env.NEXT_PUBLIC_OWNER_WHATSAPP?.trim() || '212600000000';

function getTrialEndIso(days = TRIAL_DAYS): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function normalizeWhatsappDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

/* ============================================================
   TYPES FOR PUBLIC.RESTAURANTS MARQUEE & PUBLIC.PROFILES
   ============================================================ */
interface PublicRestaurantTickerItem {
  id: string;
  name: string;
  logo_url: string | null;
  country_code: string;
  slug: string | null;
}

interface ProfileRow {
  id: string;
  email: string | null;
  full_name: string;
  mobile_number: string | null;
  account_type: string;
  user_id_code: string | null;
  preferred_language: string;
}

/* ============================================================
   WORLD COUNTRIES, CURRENCIES & TIMEZONES (WITH CUSTOM OPTION)
   ============================================================ */
const CUSTOM_VALUE = '__custom__';

interface CountryOption {
  code: string;
  label: string;
  currency: string;
  timezone: string;
}

const WORLD_COUNTRIES: CountryOption[] = [
  { code: 'AF', label: 'Afghanistan', currency: 'AFN', timezone: 'Asia/Kabul' },
  { code: 'AL', label: 'Albania', currency: 'ALL', timezone: 'Europe/Tirane' },
  { code: 'DZ', label: 'Algeria (الجزائر)', currency: 'DZD', timezone: 'Africa/Algiers' },
  { code: 'AD', label: 'Andorra', currency: 'EUR', timezone: 'Europe/Andorra' },
  { code: 'AO', label: 'Angola', currency: 'AOA', timezone: 'Africa/Luanda' },
  { code: 'AG', label: 'Antigua and Barbuda', currency: 'XCD', timezone: 'America/Antigua' },
  { code: 'AR', label: 'Argentina', currency: 'ARS', timezone: 'America/Argentina/Buenos_Aires' },
  { code: 'AM', label: 'Armenia', currency: 'AMD', timezone: 'Asia/Yerevan' },
  { code: 'AU', label: 'Australia', currency: 'AUD', timezone: 'Australia/Sydney' },
  { code: 'AT', label: 'Austria', currency: 'EUR', timezone: 'Europe/Vienna' },
  { code: 'AZ', label: 'Azerbaijan', currency: 'AZN', timezone: 'Asia/Baku' },
  { code: 'BS', label: 'Bahamas', currency: 'BSD', timezone: 'America/Nassau' },
  { code: 'BH', label: 'Bahrain (البحرين)', currency: 'BHD', timezone: 'Asia/Bahrain' },
  { code: 'BD', label: 'Bangladesh', currency: 'BDT', timezone: 'Asia/Dhaka' },
  { code: 'BB', label: 'Barbados', currency: 'BBD', timezone: 'America/Barbados' },
  { code: 'BY', label: 'Belarus', currency: 'BYN', timezone: 'Europe/Minsk' },
  { code: 'BE', label: 'Belgium', currency: 'EUR', timezone: 'Europe/Brussels' },
  { code: 'BZ', label: 'Belize', currency: 'BZD', timezone: 'America/Belize' },
  { code: 'BJ', label: 'Benin', currency: 'XOF', timezone: 'Africa/Porto-Novo' },
  { code: 'BT', label: 'Bhutan', currency: 'BTN', timezone: 'Asia/Thimphu' },
  { code: 'BO', label: 'Bolivia', currency: 'BOB', timezone: 'America/La_Paz' },
  { code: 'BA', label: 'Bosnia and Herzegovina', currency: 'BAM', timezone: 'Europe/Sarajevo' },
  { code: 'BW', label: 'Botswana', currency: 'BWP', timezone: 'Africa/Gaborone' },
  { code: 'BR', label: 'Brazil', currency: 'BRL', timezone: 'America/Sao_Paulo' },
  { code: 'BN', label: 'Brunei', currency: 'BND', timezone: 'Asia/Brunei' },
  { code: 'BG', label: 'Bulgaria', currency: 'BGN', timezone: 'Europe/Sofia' },
  { code: 'BF', label: 'Burkina Faso', currency: 'XOF', timezone: 'Africa/Ouagadougou' },
  { code: 'BI', label: 'Burundi', currency: 'BIF', timezone: 'Africa/Bujumbura' },
  { code: 'CV', label: 'Cabo Verde', currency: 'CVE', timezone: 'Atlantic/Cape_Verde' },
  { code: 'KH', label: 'Cambodia', currency: 'KHR', timezone: 'Asia/Phnom_Penh' },
  { code: 'CM', label: 'Cameroon', currency: 'XAF', timezone: 'Africa/Douala' },
  { code: 'CA', label: 'Canada', currency: 'CAD', timezone: 'America/Toronto' },
  { code: 'CF', label: 'Central African Republic', currency: 'XAF', timezone: 'Africa/Bangui' },
  { code: 'TD', label: 'Chad', currency: 'XAF', timezone: 'Africa/Ndjamena' },
  { code: 'CL', label: 'Chile', currency: 'CLP', timezone: 'America/Santiago' },
  { code: 'CN', label: 'China', currency: 'CNY', timezone: 'Asia/Shanghai' },
  { code: 'CO', label: 'Colombia', currency: 'COP', timezone: 'America/Bogota' },
  { code: 'KM', label: 'Comoros (جزر القمر)', currency: 'KMF', timezone: 'Indian/Comoro' },
  { code: 'CG', label: 'Congo', currency: 'XAF', timezone: 'Africa/Brazzaville' },
  { code: 'CD', label: 'Congo (DRC)', currency: 'CDF', timezone: 'Africa/Kinshasa' },
  { code: 'CR', label: 'Costa Rica', currency: 'CRC', timezone: 'America/Costa_Rica' },
  { code: 'CI', label: "Côte d'Ivoire", currency: 'XOF', timezone: 'Africa/Abidjan' },
  { code: 'HR', label: 'Croatia', currency: 'EUR', timezone: 'Europe/Zagreb' },
  { code: 'CU', label: 'Cuba', currency: 'CUP', timezone: 'America/Havana' },
  { code: 'CY', label: 'Cyprus', currency: 'EUR', timezone: 'Asia/Nicosia' },
  { code: 'CZ', label: 'Czechia', currency: 'CZK', timezone: 'Europe/Prague' },
  { code: 'DK', label: 'Denmark', currency: 'DKK', timezone: 'Europe/Copenhagen' },
  { code: 'DJ', label: 'Djibouti (جيبوتي)', currency: 'DJF', timezone: 'Africa/Djibouti' },
  { code: 'DM', label: 'Dominica', currency: 'XCD', timezone: 'America/Dominica' },
  { code: 'DO', label: 'Dominican Republic', currency: 'DOP', timezone: 'America/Santo_Domingo' },
  { code: 'EC', label: 'Ecuador', currency: 'USD', timezone: 'America/Guayaquil' },
  { code: 'EG', label: 'Egypt (مصر)', currency: 'EGP', timezone: 'Africa/Cairo' },
  { code: 'SV', label: 'El Salvador', currency: 'USD', timezone: 'America/El_Salvador' },
  { code: 'GQ', label: 'Equatorial Guinea', currency: 'XAF', timezone: 'Africa/Malabo' },
  { code: 'ER', label: 'Eritrea', currency: 'ERN', timezone: 'Africa/Asmara' },
  { code: 'EE', label: 'Estonia', currency: 'EUR', timezone: 'Europe/Tallinn' },
  { code: 'SZ', label: 'Eswatini', currency: 'SZL', timezone: 'Africa/Mbabane' },
  { code: 'ET', label: 'Ethiopia', currency: 'ETB', timezone: 'Africa/Addis_Ababa' },
  { code: 'FJ', label: 'Fiji', currency: 'FJD', timezone: 'Pacific/Fiji' },
  { code: 'FI', label: 'Finland', currency: 'EUR', timezone: 'Europe/Helsinki' },
  { code: 'FR', label: 'France', currency: 'EUR', timezone: 'Europe/Paris' },
  { code: 'GA', label: 'Gabon', currency: 'XAF', timezone: 'Africa/Libreville' },
  { code: 'GM', label: 'Gambia', currency: 'GMD', timezone: 'Africa/Banjul' },
  { code: 'GE', label: 'Georgia', currency: 'GEL', timezone: 'Asia/Tbilisi' },
  { code: 'DE', label: 'Germany', currency: 'EUR', timezone: 'Europe/Berlin' },
  { code: 'GH', label: 'Ghana', currency: 'GHS', timezone: 'Africa/Accra' },
  { code: 'GR', label: 'Greece', currency: 'EUR', timezone: 'Europe/Athens' },
  { code: 'GD', label: 'Grenada', currency: 'XCD', timezone: 'America/Grenada' },
  { code: 'GT', label: 'Guatemala', currency: 'GTQ', timezone: 'America/Guatemala' },
  { code: 'GN', label: 'Guinea', currency: 'GNF', timezone: 'Africa/Conakry' },
  { code: 'GW', label: 'Guinea-Bissau', currency: 'XOF', timezone: 'Africa/Bissau' },
  { code: 'GY', label: 'Guyana', currency: 'GYD', timezone: 'America/Guyana' },
  { code: 'HT', label: 'Haiti', currency: 'HTG', timezone: 'America/Port-au-Prince' },
  { code: 'HN', label: 'Honduras', currency: 'HNL', timezone: 'America/Tegucigalpa' },
  { code: 'HU', label: 'Hungary', currency: 'HUF', timezone: 'Europe/Budapest' },
  { code: 'IS', label: 'Iceland', currency: 'ISK', timezone: 'Atlantic/Reykjavik' },
  { code: 'IN', label: 'India', currency: 'INR', timezone: 'Asia/Kolkata' },
  { code: 'ID', label: 'Indonesia', currency: 'IDR', timezone: 'Asia/Jakarta' },
  { code: 'IR', label: 'Iran', currency: 'IRR', timezone: 'Asia/Tehran' },
  { code: 'IQ', label: 'Iraq (العراق)', currency: 'IQD', timezone: 'Asia/Baghdad' },
  { code: 'IE', label: 'Ireland', currency: 'EUR', timezone: 'Europe/Dublin' },
  { code: 'IL', label: 'Israel', currency: 'ILS', timezone: 'Asia/Jerusalem' },
  { code: 'IT', label: 'Italy', currency: 'EUR', timezone: 'Europe/Rome' },
  { code: 'JM', label: 'Jamaica', currency: 'JMD', timezone: 'America/Jamaica' },
  { code: 'JP', label: 'Japan', currency: 'JPY', timezone: 'Asia/Tokyo' },
  { code: 'JO', label: 'Jordan (الأردن)', currency: 'JOD', timezone: 'Asia/Amman' },
  { code: 'KZ', label: 'Kazakhstan', currency: 'KZT', timezone: 'Asia/Almaty' },
  { code: 'KE', label: 'Kenya', currency: 'KES', timezone: 'Africa/Nairobi' },
  { code: 'KI', label: 'Kiribati', currency: 'AUD', timezone: 'Pacific/Tarawa' },
  { code: 'KP', label: 'North Korea', currency: 'KPW', timezone: 'Asia/Pyongyang' },
  { code: 'KR', label: 'South Korea', currency: 'KRW', timezone: 'Asia/Seoul' },
  { code: 'KW', label: 'Kuwait (الكويت)', currency: 'KWD', timezone: 'Asia/Kuwait' },
  { code: 'KG', label: 'Kyrgyzstan', currency: 'KGS', timezone: 'Asia/Bishkek' },
  { code: 'LA', label: 'Laos', currency: 'LAK', timezone: 'Asia/Vientiane' },
  { code: 'LV', label: 'Latvia', currency: 'EUR', timezone: 'Europe/Riga' },
  { code: 'LB', label: 'Lebanon (لبنان)', currency: 'LBP', timezone: 'Asia/Beirut' },
  { code: 'LS', label: 'Lesotho', currency: 'LSL', timezone: 'Africa/Maseru' },
  { code: 'LR', label: 'Liberia', currency: 'LRD', timezone: 'Africa/Monrovia' },
  { code: 'LY', label: 'Libya (ليبيا)', currency: 'LYD', timezone: 'Africa/Tripoli' },
  { code: 'LI', label: 'Liechtenstein', currency: 'CHF', timezone: 'Europe/Vaduz' },
  { code: 'LT', label: 'Lithuania', currency: 'EUR', timezone: 'Europe/Vilnius' },
  { code: 'LU', label: 'Luxembourg', currency: 'EUR', timezone: 'Europe/Luxembourg' },
  { code: 'MG', label: 'Madagascar', currency: 'MGA', timezone: 'Indian/Antananarivo' },
  { code: 'MW', label: 'Malawi', currency: 'MWK', timezone: 'Africa/Blantyre' },
  { code: 'MY', label: 'Malaysia', currency: 'MYR', timezone: 'Asia/Kuala_Lumpur' },
  { code: 'MV', label: 'Maldives', currency: 'MVR', timezone: 'Indian/Maldives' },
  { code: 'ML', label: 'Mali', currency: 'XOF', timezone: 'Africa/Bamako' },
  { code: 'MT', label: 'Malta', currency: 'EUR', timezone: 'Europe/Malta' },
  { code: 'MH', label: 'Marshall Islands', currency: 'USD', timezone: 'Pacific/Majuro' },
  { code: 'MR', label: 'Mauritania (موريتانيا)', currency: 'MRU', timezone: 'Africa/Nouakchott' },
  { code: 'MU', label: 'Mauritius', currency: 'MUR', timezone: 'Indian/Mauritius' },
  { code: 'MX', label: 'Mexico', currency: 'MXN', timezone: 'America/Mexico_City' },
  { code: 'FM', label: 'Micronesia', currency: 'USD', timezone: 'Pacific/Pohnpei' },
  { code: 'MD', label: 'Moldova', currency: 'MDL', timezone: 'Europe/Chisinau' },
  { code: 'MC', label: 'Monaco', currency: 'EUR', timezone: 'Europe/Monaco' },
  { code: 'MN', label: 'Mongolia', currency: 'MNT', timezone: 'Asia/Ulaanbaatar' },
  { code: 'ME', label: 'Montenegro', currency: 'EUR', timezone: 'Europe/Podgorica' },
  { code: 'MA', label: 'Morocco (المغرب)', currency: 'MAD', timezone: 'Africa/Casablanca' },
  { code: 'MZ', label: 'Mozambique', currency: 'MZN', timezone: 'Africa/Maputo' },
  { code: 'MM', label: 'Myanmar', currency: 'MMK', timezone: 'Asia/Yangon' },
  { code: 'NA', label: 'Namibia', currency: 'NAD', timezone: 'Africa/Windhoek' },
  { code: 'NR', label: 'Nauru', currency: 'AUD', timezone: 'Pacific/Nauru' },
  { code: 'NP', label: 'Nepal', currency: 'NPR', timezone: 'Asia/Kathmandu' },
  { code: 'NL', label: 'Netherlands', currency: 'EUR', timezone: 'Europe/Amsterdam' },
  { code: 'NZ', label: 'New Zealand', currency: 'NZD', timezone: 'Pacific/Auckland' },
  { code: 'NI', label: 'Nicaragua', currency: 'NIO', timezone: 'America/Managua' },
  { code: 'NE', label: 'Niger', currency: 'XOF', timezone: 'Africa/Niamey' },
  { code: 'NG', label: 'Nigeria', currency: 'NGN', timezone: 'Africa/Lagos' },
  { code: 'MK', label: 'North Macedonia', currency: 'MKD', timezone: 'Europe/Skopje' },
  { code: 'NO', label: 'Norway', currency: 'NOK', timezone: 'Europe/Oslo' },
  { code: 'OM', label: 'Oman (عمان)', currency: 'OMR', timezone: 'Asia/Muscat' },
  { code: 'PK', label: 'Pakistan', currency: 'PKR', timezone: 'Asia/Karachi' },
  { code: 'PW', label: 'Palau', currency: 'USD', timezone: 'Pacific/Palau' },
  { code: 'PS', label: 'Palestine (فلسطين)', currency: 'ILS', timezone: 'Asia/Gaza' },
  { code: 'PA', label: 'Panama', currency: 'PAB', timezone: 'America/Panama' },
  { code: 'PG', label: 'Papua New Guinea', currency: 'PGK', timezone: 'Pacific/Port_Moresby' },
  { code: 'PY', label: 'Paraguay', currency: 'PYG', timezone: 'America/Asuncion' },
  { code: 'PE', label: 'Peru', currency: 'PEN', timezone: 'America/Lima' },
  { code: 'PH', label: 'Philippines', currency: 'PHP', timezone: 'Asia/Manila' },
  { code: 'PL', label: 'Poland', currency: 'PLN', timezone: 'Europe/Warsaw' },
  { code: 'PT', label: 'Portugal', currency: 'EUR', timezone: 'Europe/Lisbon' },
  { code: 'QA', label: 'Qatar (قطر)', currency: 'QAR', timezone: 'Asia/Qatar' },
  { code: 'RO', label: 'Romania', currency: 'RON', timezone: 'Europe/Bucharest' },
  { code: 'RU', label: 'Russia', currency: 'RUB', timezone: 'Europe/Moscow' },
  { code: 'RW', label: 'Rwanda', currency: 'RWF', timezone: 'Africa/Kigali' },
  { code: 'KN', label: 'Saint Kitts and Nevis', currency: 'XCD', timezone: 'America/St_Kitts' },
  { code: 'LC', label: 'Saint Lucia', currency: 'XCD', timezone: 'America/St_Lucia' },
  { code: 'VC', label: 'Saint Vincent and the Grenadines', currency: 'XCD', timezone: 'America/St_Vincent' },
  { code: 'WS', label: 'Samoa', currency: 'WST', timezone: 'Pacific/Apia' },
  { code: 'SM', label: 'San Marino', currency: 'EUR', timezone: 'Europe/San_Marino' },
  { code: 'ST', label: 'Sao Tome and Principe', currency: 'STN', timezone: 'Africa/Sao_Tome' },
  { code: 'SA', label: 'Saudi Arabia (السعودية)', currency: 'SAR', timezone: 'Asia/Riyadh' },
  { code: 'SN', label: 'Senegal', currency: 'XOF', timezone: 'Africa/Dakar' },
  { code: 'RS', label: 'Serbia', currency: 'RSD', timezone: 'Europe/Belgrade' },
  { code: 'SC', label: 'Seychelles', currency: 'SCR', timezone: 'Indian/Mahe' },
  { code: 'SL', label: 'Sierra Leone', currency: 'SLE', timezone: 'Africa/Freetown' },
  { code: 'SG', label: 'Singapore', currency: 'SGD', timezone: 'Asia/Singapore' },
  { code: 'SK', label: 'Slovakia', currency: 'EUR', timezone: 'Europe/Bratislava' },
  { code: 'SI', label: 'Slovenia', currency: 'EUR', timezone: 'Europe/Ljubljana' },
  { code: 'SB', label: 'Solomon Islands', currency: 'SBD', timezone: 'Pacific/Guadalcanal' },
  { code: 'SO', label: 'Somalia (الصومال)', currency: 'SOS', timezone: 'Africa/Mogadishu' },
  { code: 'ZA', label: 'South Africa', currency: 'ZAR', timezone: 'Africa/Johannesburg' },
  { code: 'SS', label: 'South Sudan', currency: 'SSP', timezone: 'Africa/Juba' },
  { code: 'ES', label: 'Spain', currency: 'EUR', timezone: 'Europe/Madrid' },
  { code: 'LK', label: 'Sri Lanka', currency: 'LKR', timezone: 'Asia/Colombo' },
  { code: 'SD', label: 'Sudan (السودان)', currency: 'SDG', timezone: 'Africa/Khartoum' },
  { code: 'SR', label: 'Suriname', currency: 'SRD', timezone: 'America/Paramaribo' },
  { code: 'SE', label: 'Sweden', currency: 'SEK', timezone: 'Europe/Stockholm' },
  { code: 'CH', label: 'Switzerland', currency: 'CHF', timezone: 'Europe/Zurich' },
  { code: 'SY', label: 'Syria (سوريا)', currency: 'SYP', timezone: 'Asia/Damascus' },
  { code: 'TW', label: 'Taiwan', currency: 'TWD', timezone: 'Asia/Taipei' },
  { code: 'TJ', label: 'Tajikistan', currency: 'TJS', timezone: 'Asia/Dushanbe' },
  { code: 'TZ', label: 'Tanzania', currency: 'TZS', timezone: 'Africa/Dar_es_Salaam' },
  { code: 'TH', label: 'Thailand', currency: 'THB', timezone: 'Asia/Bangkok' },
  { code: 'TL', label: 'Timor-Leste', currency: 'USD', timezone: 'Asia/Dili' },
  { code: 'TG', label: 'Togo', currency: 'XOF', timezone: 'Africa/Lome' },
  { code: 'TO', label: 'Tonga', currency: 'TOP', timezone: 'Pacific/Tongatapu' },
  { code: 'TT', label: 'Trinidad and Tobago', currency: 'TTD', timezone: 'America/Port_of_Spain' },
  { code: 'TN', label: 'Tunisia (تونس)', currency: 'TND', timezone: 'Africa/Tunis' },
  { code: 'TR', label: 'Turkey', currency: 'TRY', timezone: 'Europe/Istanbul' },
  { code: 'TM', label: 'Turkmenistan', currency: 'TMT', timezone: 'Asia/Ashgabat' },
  { code: 'TV', label: 'Tuvalu', currency: 'AUD', timezone: 'Pacific/Funafuti' },
  { code: 'UG', label: 'Uganda', currency: 'UGX', timezone: 'Africa/Kampala' },
  { code: 'UA', label: 'Ukraine', currency: 'UAH', timezone: 'Europe/Kyiv' },
  { code: 'AE', label: 'UAE (الإمارات)', currency: 'AED', timezone: 'Asia/Dubai' },
  { code: 'GB', label: 'United Kingdom', currency: 'GBP', timezone: 'Europe/London' },
  { code: 'US', label: 'United States', currency: 'USD', timezone: 'America/New_York' },
  { code: 'UY', label: 'Uruguay', currency: 'UYU', timezone: 'America/Montevideo' },
  { code: 'UZ', label: 'Uzbekistan', currency: 'UZS', timezone: 'Asia/Tashkent' },
  { code: 'VU', label: 'Vanuatu', currency: 'VUV', timezone: 'Pacific/Efate' },
  { code: 'VA', label: 'Vatican City', currency: 'EUR', timezone: 'Europe/Vatican' },
  { code: 'VE', label: 'Venezuela', currency: 'VES', timezone: 'America/Caracas' },
  { code: 'VN', label: 'Vietnam', currency: 'VND', timezone: 'Asia/Ho_Chi_Minh' },
  { code: 'YE', label: 'Yemen (اليمن)', currency: 'YER', timezone: 'Asia/Aden' },
  { code: 'ZM', label: 'Zambia', currency: 'ZMW', timezone: 'Africa/Lusaka' },
  { code: 'ZW', label: 'Zimbabwe', currency: 'ZWL', timezone: 'Africa/Harare' },
];

const COUNTRY_NAME_BY_CODE = new Map(
  WORLD_COUNTRIES.map((c) => [c.code.toUpperCase(), c.label])
);

function getCountryFlagEmoji(code: string): string {
  const clean = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(clean)) return '🌍';
  return String.fromCodePoint(
    ...Array.from(clean).map((ch) => 127397 + ch.charCodeAt(0))
  );
}

function getCountryDisplayLabel(code: string): string {
  const clean = (code || 'US').trim().toUpperCase();
  return COUNTRY_NAME_BY_CODE.get(clean) || clean;
}

const WORLD_CURRENCIES: { code: string; label: string }[] = Array.from(
  new Map(
    WORLD_COUNTRIES.map((c) => [
      c.currency,
      { code: c.currency, label: `${c.currency} — ${c.label}` },
    ])
  ).values()
).sort((a, b) => a.code.localeCompare(b.code));

const WORLD_TIMEZONES: string[] = Array.from(
  new Set([
    ...WORLD_COUNTRIES.map((c) => c.timezone),
    'America/Los_Angeles',
    'America/Chicago',
    'America/Denver',
    'Asia/Hong_Kong',
    'Asia/Seoul',
    'Pacific/Honolulu',
    'UTC',
  ])
).sort((a, b) => a.localeCompare(b));

/* ============================================================
   TRANSLATIONS (DEFAULT: ENGLISH)
   ============================================================ */
const en = {
  brand_tag: 'AIOR Operation System',
  nav_features: 'Modules',
  nav_platform: 'Platform',
  nav_pricing: 'Pricing',
  nav_faq: 'FAQ',
  login: 'Login',
  signup: 'Start Free Trial',
  skip: 'Skip to content',

  hero_title_1: 'Run your entire restaurant',
  hero_title_2: 'from one powerful platform.',
  hero_desc:
    'Command every margin, shift, and guest touchpoint with surgical clarity — uniting high-velocity POS, real-time inventory, live P&L, finance, staff, and suppliers with a bespoke guest experience for menus, reservations, and loyalty.',
  hero_cta: 'Start 14-day free trial',
  hero_demo: 'Explore modules',
  trust_label: 'Active restaurants on AIOR',
  trust_empty: 'Active restaurants will appear here automatically.',

  stat_1_label: 'Active venues',
  stat_2_label: 'Lower food costs',
  stat_3_label: 'Uptime SLA',
  stat_4_label: 'Human support',

  feat_title: 'All in one platforme',
  feat_1_title: 'Smart POS & Digital Menus',
  feat_1_desc:
    'Lightning-fast point of sale with real-time digital menus, split bills, and instant QR ordering.',
  feat_2_title: 'Inventory Control',
  feat_2_desc:
    'Automated stock depletion, low-stock alerts, waste tracking, and precise recipe costing.',
  feat_3_title: 'Finance & Live P&L',
  feat_3_desc:
    'Real-time profit & loss, cash flow, tax summaries, and expense intelligence at your fingertips.',
  feat_4_title: 'Staff & Attendance',
  feat_4_desc:
    'Shift scheduling, biometric-ready clock-in/out, payroll timesheets, and performance tracking.',
  feat_5_title: 'Supplier & Kitchen Invoices',
  feat_5_desc:
    'Purchase orders, vendor invoice matching, price-drift alerts, and delivery schedules.',
  feat_6_title: 'Menu Builder & Loyalty',
  feat_6_desc:
    'Launch seasonal menus in minutes and turn first-time diners into high-retention VIPs.',

  plat_title: 'Three apps in one system',
  plat_subtitle:
    'Dedicated workspaces for your venue operations, your floor and kitchen crew, and your guests.',
  plat_resto_title: 'For your restaurant',
  plat_resto_1: 'POS, inventory, live P&L & finance control',
  plat_resto_2: 'Team management, roles & supplier invoicing',
  plat_resto_3: 'Menu builder, multi-branch analytics & pricing',
  plat_team_title: 'For your team',
  plat_team_1: 'Clock in / clock out with live attendance',
  plat_team_2: 'Shift scheduling, roles & handoffs',
  plat_team_3: 'Tasks, checklists & performance',
  plat_guest_title: 'For your guests',
  plat_guest_1: 'Digital menu, photos & prices',
  plat_guest_2: 'Reservations & opening hours',
  plat_guest_3: 'Discounts, points & loyalty wallet',

  how_title: 'Live in minutes, not months',
  how_subtitle:
    'Zero proprietary hardware. Zero IT delays. Launch your entire operation in three steps.',
  how_1_title: 'Create your account',
  how_1_desc: 'Sign up free and configure your restaurant profile in under two minutes.',
  how_2_title: 'Add menu, team & suppliers',
  how_2_desc:
    'Import your menu, invite staff with granular roles, and sync inventory and vendors.',
  how_3_title: 'Go live & grow',
  how_3_desc:
    'Process orders, monitor live P&L, and compound guest loyalty automatically.',

  compare_title: 'Why teams switch to us',
  compare_col_feature: 'Capability',
  compare_col_us: 'AIOR',
  compare_col_them: 'Typical stack',
  compare_1: 'POS, inventory & finance in one place',
  compare_2: 'Team attendance & clock-in/out',
  compare_3: 'Guest app: menu, reservations & loyalty',
  compare_4: 'Live P&L without spreadsheets',
  compare_5: 'One login for the whole team',

  pricing_title: '14-day free trial, then $99 / month',
  pricing_subtitle:
    'Try AIOR free for 14 days — after the trial ends, billing is $99 per month.',
  popular: '14-Day Trial',
  plan_name: 'AIOR Pro',
  price_amount: '$99',
  per_month: 'per month after 14-day free trial',
  plan_desc:
    'Enjoy a 14-day free trial with full access to POS, inventory, live P&L, team management, menu builder, and loyalty — then $99 / month.',
  feature_check: 'POS, Inventory, Finance & Live P&L',
  plan_f2: 'Unlimited staff accounts & roles',
  plan_f3: 'Supplier & purchase management',
  plan_f4: 'Menu builder & automated loyalty wallet',
  plan_f5: 'Priority 24/7 human support',
  select_plan: 'Start 14-day free trial',
  custom_service_title: 'Need a specific service only?',
  custom_service_desc:
    'Restaurants that want to activate only a specific service must message the platform owner on WhatsApp for verification.',
  custom_service_cta: 'Message on WhatsApp',

  faq_title: 'Frequently asked questions',
  faq_1_q: 'Do I need special hardware?',
  faq_1_a: 'No. It runs in any modern browser on phones, tablets, POS terminals, and desktops.',
  faq_2_q: 'Can each staff member have their own login?',
  faq_2_a:
    'Yes. Invite unlimited team members with role permissions, and they clock in and out from their own accounts.',
  faq_3_q: 'Is there a guest-facing app?',
  faq_3_a:
    'Yes — every venue gets a guest experience with live menus, opening hours, reservations, and loyalty rewards.',
  faq_4_q: 'How long is the free trial and what is the price after?',
  faq_4_a:
    'New restaurants get a 14-day free trial, and after that the subscription is $99 per month.',
  faq_5_q: 'Can I cancel anytime?',
  faq_5_a: 'Yes. Cancel in one click with zero lock-in contracts.',

  modal_login_title: 'Welcome back',
  modal_signup_title: 'Create your account',
  modal_login_sub: 'Enter your credentials to access your dashboard.',
  modal_signup_sub: 'Fill in your details to start your 14-day free trial.',
  forgot_title: 'Reset your password',
  forgot_sub: "We'll email you a secure reset link.",
  account_type_label: 'Account type',
  type_restaurant: 'Restaurant owner',
  type_client: 'Client / customer',
  email_label: 'Email address',
  pass_label: 'Password',
  pass_confirm_label: 'Confirm password',
  name_label: 'Restaurant name',
  country_label: 'Country',
  currency_label: 'Currency',
  timezone_label: 'Local timezone',
  custom_option: 'Custom (enter manually)',
  custom_country_placeholder: 'Country code or name (e.g. MA or Morocco)',
  custom_currency_placeholder: 'Currency code (e.g. MAD, USD)',
  custom_timezone_placeholder: 'Timezone (e.g. Africa/Casablanca)',
  fullname_label: 'Full name',
  mobile_label: 'Mobile / WhatsApp number',
  preferred_lang_label: 'Preferred language',
  submit_login: 'Login to dashboard',
  submit_signup: 'Complete registration',
  forgot_link: 'Forgot password?',
  send_reset: 'Send reset link',
  back_to_login: 'Back to login',
  terms_agree: 'I agree to the',
  terms_link: 'Terms',
  and_word: 'and',
  privacy_link: 'Privacy Policy',
  strength_weak: 'Weak',
  strength_fair: 'Fair',
  strength_good: 'Good',
  strength_strong: 'Strong',
  check_email: 'Account created! Confirm your email, then login to sync.',
  redirecting_to_login: 'Opening login window in',
  seconds_short: 's...',
  reset_sent: 'Reset link sent — check your inbox.',
  err_pass_mismatch: 'Passwords do not match.',
  err_bad_credentials: 'Invalid email or password.',
  err_email_used: 'This email is already registered.',
  err_email_invalid: 'Please enter a valid email.',
  err_email_unconfirmed: 'Please confirm your email first.',
  err_pass_short: 'Password must be at least 8 characters.',
  err_too_many: 'Too many attempts. Try again shortly.',
  err_network: 'Network error. Check your connection.',
  err_generic: 'Something went wrong. Please try again.',
  err_terms: 'Please accept the terms to continue.',
  err_service_unconfigured:
    'Authentication service is not configured yet. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.',
  success_signup: 'Account created & saved!',
  success_login: 'Logged in successfully!',
  no_account_text: "Don't have an account?",
  create_one_link: 'Create one',
  have_account_text: 'Already have an account?',
  login_here_link: 'Login here',

  cookie_text: 'We use cookies to improve your experience.',
  cookie_accept: 'Accept',
  cookie_decline: 'Decline',
  back_to_top: 'Back to top',
  theme_toggle: 'Toggle theme',
  close: 'Close',
  menu: 'Menu',

  mock_dashboard: 'Dashboard',
  mock_today: "Today's Overview",
  mock_live: 'Live',
  mock_updated: 'updated just now',
  mock_revenue: 'Revenue',
  mock_orders: 'Orders',
  mock_foodcost: 'Food cost',

  footer_text: 'AIOR Operation System for modern restaurants and franchises.',
  footer_rights: 'All rights reserved.',
  footer_product: 'Product',
  footer_company: 'Company',
  footer_legal: 'Legal',
} as const;

type Shape = Record<keyof typeof en, string>;

const fr: Shape = {
  ...en,
  nav_features: 'Modules',
  nav_platform: 'Plateforme',
  nav_pricing: 'Tarifs',
  nav_faq: 'FAQ',
  login: 'Connexion',
  signup: 'Essai 14 jours',
  hero_title_1: 'Gérez tout votre restaurant',
  hero_title_2: 'depuis une seule plateforme.',
  hero_desc:
    'Pilotez vos marges, équipes et parcours clients avec précision : caisse POS, stock temps réel, P&L en direct, finance et fournisseurs, unis à une app dédiée pour menus, réservations et fidélité.',
  hero_cta: 'Essai gratuit 14 jours',
  hero_demo: 'Explorer les modules',
  trust_label: 'Restaurants actifs sur AIOR',
  feat_title: 'All in one platforme',
  plat_title: 'Three apps in one system',
  plat_resto_title: 'Pour votre restaurant',
  plat_resto_1: 'POS, stock, P&L en direct & finance',
  plat_resto_2: 'Gestion équipe, rôles & factures fournisseurs',
  plat_resto_3: 'Créateur de menu, multi-sites & tarifs',
  pricing_title: 'Essai gratuit 14 jours, puis 99 $ / mois',
  pricing_subtitle:
    'Testez AIOR gratuitement pendant 14 jours, puis l’abonnement est de 99 $ par mois.',
  popular: 'Essai 14 jours',
  price_amount: '99 $',
  per_month: 'par mois après l’essai gratuit de 14 jours',
  custom_service_title: 'Besoin d’un seul service ?',
  custom_service_desc:
    'Les restaurants souhaitant activer un service spécifique doivent contacter le propriétaire de la plateforme sur WhatsApp pour vérification.',
  custom_service_cta: 'Contacter sur WhatsApp',
  faq_4_q: 'Combien dure l’essai gratuit et quel est le tarif ensuite ?',
  faq_4_a:
    'L’essai gratuit dure 14 jours, puis l’abonnement est de 99 $ par mois.',
  modal_login_title: 'Bon retour',
  modal_signup_title: 'Créez votre compte',
  modal_login_sub: 'Saisissez vos identifiants pour accéder au tableau de bord.',
  modal_signup_sub: 'Remplissez vos informations pour démarrer l’essai de 14 jours.',
  account_type_label: 'Type de compte',
  type_restaurant: 'Propriétaire',
  type_client: 'Client',
  email_label: 'Email',
  pass_label: 'Mot de passe',
  pass_confirm_label: 'Confirmer le mot de passe',
  name_label: 'Nom du restaurant',
  country_label: 'Pays',
  currency_label: 'Devise',
  timezone_label: 'Fuseau horaire local',
  fullname_label: 'Nom complet',
  mobile_label: 'Mobile / WhatsApp',
  preferred_lang_label: 'Langue préférée',
  submit_login: 'Se connecter',
  submit_signup: "Finaliser l'inscription",
  check_email: 'Compte créé ! Confirmez votre email puis connectez-vous.',
  success_signup: 'Compte créé et enregistré !',
  success_login: 'Connexion réussie !',
};

const ru: Shape = {
  ...en,
  nav_features: 'Модули',
  nav_platform: 'Платформа',
  nav_pricing: 'Цены',
  nav_faq: 'FAQ',
  login: 'Войти',
  signup: '14 дней бесплатно',
  hero_title_1: 'Управляйте всем рестораном',
  hero_title_2: 'с одной мощной платформы.',
  hero_desc:
    'Контролируйте маржу, смены и путь гостя: POS, склад в реальном времени, live P&L, финансы и поставщики плюс гостевое приложение для меню, бронирования и лояльности.',
  hero_cta: 'Начать 14-дневный триал',
  hero_demo: 'Посмотреть модули',
  trust_label: 'Активные рестораны на AIOR',
  feat_title: 'All in one platforme',
  plat_title: 'Три приложения в одной системе',
  plat_resto_title: 'Для вашего ресторана',
  plat_resto_1: 'POS, склад, live P&L и финансы',
  plat_resto_2: 'Управление командой, роли и счета поставщиков',
  plat_resto_3: 'Конструктор меню, сети и аналитика',
  pricing_title: '14 дней бесплатно, затем $99 / мес',
  pricing_subtitle:
    'Бесплатный пробный период 14 дней, после чего стоимость составляет $99 в месяц.',
  popular: 'Триал 14 дней',
  price_amount: '$99',
  per_month: 'в месяц после 14 дней бесплатно',
  custom_service_title: 'Нужен только один сервис?',
  custom_service_desc:
    'Ресторанам, которым нужен только отдельный сервис, необходимо написать владельцу платформы в WhatsApp для проверки.',
  custom_service_cta: 'Написать в WhatsApp',
  faq_4_q: 'Сколько длится триал и какая цена дальше?',
  faq_4_a:
    'Пробный период длится 14 дней, затем подписка стоит $99 в месяц.',
  modal_login_title: 'С возвращением',
  modal_signup_title: 'Создайте аккаунт',
  account_type_label: 'Тип аккаунта',
  type_restaurant: 'Владелец',
  type_client: 'Клиент',
  email_label: 'Эл. почта',
  pass_label: 'Пароль',
  pass_confirm_label: 'Подтвердите пароль',
  name_label: 'Название ресторана',
  country_label: 'Страна',
  currency_label: 'Валюта',
  timezone_label: 'Часовой пояс',
  fullname_label: 'Полное имя',
  mobile_label: 'Телефон / WhatsApp',
  preferred_lang_label: 'Язык',
  submit_login: 'Войти',
  submit_signup: 'Завершить',
  check_email: 'Аккаунт создан! Подтвердите почту и войдите.',
  success_signup: 'Аккаунт создан и сохранён!',
  success_login: 'Вход выполнен!',
};

const ar: Shape = {
  ...en,
  brand_tag: 'AIOR Operation System',
  nav_features: 'الوحدات',
  nav_platform: 'المنصة',
  nav_pricing: 'الأسعار',
  nav_faq: 'الأسئلة',
  login: 'تسجيل الدخول',
  signup: 'تجربة 14 يوم',
  skip: 'تخطَّ إلى المحتوى',
  hero_title_1: 'أدر مطعمك بالكامل',
  hero_title_2: 'من منصة واحدة قوية.',
  hero_desc:
    'تحكّم في الهوامش والورديات وتجربة الضيف بدقة عالية — عبر منظومة تجمع نقاط البيع السريعة، المخزون اللحظي، P&L المباشر، المالية، الموظفين والموردين مع تجربة متكاملة للمنيو والحجوزات والولاء.',
  hero_cta: 'ابدأ تجربة 14 يوم مجاناً',
  hero_demo: 'استكشف الوحدات',
  trust_label: 'المطاعم النشطة على AIOR',
  trust_empty: 'ستظهر المطاعم المسجلة في قاعدة البيانات هنا تلقائياً.',
  stat_1_label: 'منشأة نشطة',
  stat_2_label: 'انخفاض تكاليف الطعام',
  stat_3_label: 'جهوزية النظام',
  stat_4_label: 'دعم بشري',
  feat_title: 'All in one platforme',
  feat_1_title: 'نقاط بيع ومنيو رقمي',
  feat_1_desc: 'كاشير فائق السرعة مع منيو رقمي، تقسيم الفواتير، وطلب عبر QR.',
  feat_2_title: 'إدارة المخزون',
  feat_2_desc: 'تتبع تلقائي مع تنبيهات النقص، رصد الهدر، وحساب تكلفة الوصفات.',
  feat_3_title: 'المالية والأرباح اللحظية',
  feat_3_desc: 'تقارير أرباح وخسائر لحظية، تدفق نقدي، ومصروفات بدقة.',
  feat_4_title: 'الموظفون والحضور',
  feat_4_desc: 'ورديات، تسجيل حضور وانصراف، كشوف رواتب، ومتابعة الأداء.',
  feat_5_title: 'الموردون وفواتير المطبخ',
  feat_5_desc: 'أوامر شراء، مطابقة فواتير الموردين، وتنبيهات تغيّر الأسعار.',
  feat_6_title: 'بناء المنيو والولاء',
  feat_6_desc: 'صمّم منيوك في دقائق وحوّل الزوار إلى عملاء دائمين بمحفظة ولاء.',
  plat_title: 'ثلاثة تطبيقات في نظام واحد',
  plat_subtitle: 'مساحات مخصصة لإدارة المطعم، وفريق العمل، والزبائن.',
  plat_resto_title: 'لمطعمك',
  plat_resto_1: 'POS، المخزون، P&L المباشر والمالية',
  plat_resto_2: 'إدارة الفريق، الصلاحيات وفواتير الموردين',
  plat_resto_3: 'بناء المنيو، تعدد الفروع والتسعير',
  plat_team_title: 'لفريقك',
  plat_team_1: 'تسجيل حضور وانصراف فوري',
  plat_team_2: 'جدولة الورديات والأدوار',
  plat_team_3: 'المهام وقوائم الإنجاز والأداء',
  plat_guest_title: 'لزبائنك',
  plat_guest_1: 'منيو رقمي بالصور والأسعار',
  plat_guest_2: 'الحجوزات وأوقات العمل',
  plat_guest_3: 'التخفيضات والنقاط ومحفظة الولاء',
  how_title: 'انطلق في دقائق',
  how_subtitle: 'بدون أجهزة خاصة ولا تعقيد. ثلاث خطوات.',
  how_1_title: 'أنشئ حسابك',
  how_1_desc: 'سجّل مجاناً وأنشئ ملف مطعمك في دقيقتين.',
  how_2_title: 'أضف المنيو والفريق',
  how_2_desc: 'استورد منيوك، ادعُ موظفيك، واربط المخزون والموردين.',
  how_3_title: 'انطلق وطوّر',
  how_3_desc: 'ابدأ البيع وتابع أرباحك وحوّل الزوار لعملاء دائمين.',
  compare_title: 'لماذا يختاروننا',
  compare_col_feature: 'الميزة',
  compare_col_us: 'AIOR',
  compare_col_them: 'الأنظمة التقليدية',
  compare_1: 'POS والمخزون والمالية معاً',
  compare_2: 'حضور الفريق وتسجيل الدخول',
  compare_3: 'تطبيق الزبون: منيو وحجوزات وولاء',
  compare_4: 'أرباح فورية بلا جداول',
  compare_5: 'دخول واحد لكل الفريق',
  pricing_title: 'فترة تجريب 14 يوم، ثم 99$ لكل شهر',
  pricing_subtitle:
    'استفد من فترة تجريب مجانية لمدة 14 يوماً، وبعد انتهائها يصبح الاشتراك 99 دولاراً شهرياً.',
  popular: 'تجريب 14 يوم',
  plan_name: 'باقة AIOR الاحترافية',
  price_amount: '99$',
  per_month: 'لكل شهر بعد فترة التجريب (14 يوم مجاناً)',
  plan_desc:
    'فترة تجريب مجانية لمدة 14 يوماً تشمل POS والمخزون و P&L المباشر وإدارة الفريق وبناء المنيو والولاء، ثم 99$ شهرياً.',
  feature_check: 'نقاط البيع والمخزون والمالية و P&L المباشر',
  plan_f2: 'حسابات موظفين وصلاحيات غير محدودة',
  plan_f3: 'إدارة الموردين والمشتريات',
  plan_f4: 'بناء المنيو ومحفظة ولاء تلقائية',
  plan_f5: 'دعم بشري 24/7 ذو أولوية',
  select_plan: 'ابدأ تجربة 14 يوم مجاناً',
  custom_service_title: 'تريد خدمة معينة فقط؟',
  custom_service_desc:
    'المطاعم التي ترغب في الاستفادة من خدمة معينة فقط يجب أن تراسل صاحب المنصة عبر واتساب للتحقق.',
  custom_service_cta: 'راسلنا على واتساب',
  faq_title: 'الأسئلة الشائعة',
  faq_1_q: 'هل أحتاج أجهزة خاصة؟',
  faq_1_a: 'لا. يعمل في أي متصفح على الهاتف واللوحي والحاسوب.',
  faq_2_q: 'هل لكل موظف حساب خاص؟',
  faq_2_a: 'نعم. ادعُ فريقك بصلاحيات، ويسجلون حضورهم من حساباتهم.',
  faq_3_q: 'هل هناك تطبيق للزبائن؟',
  faq_3_a: 'نعم — تجربة متكاملة للزبون فيها المنيو والأوقات والحجوزات والولاء.',
  faq_4_q: 'ما مدة التجريب وكم الثمن بعدها؟',
  faq_4_a:
    'فترة التجريب 14 يوماً مجاناً، وبعدها يصبح الاشتراك 99 دولاراً لكل شهر.',
  faq_5_q: 'هل يمكن الإلغاء؟',
  faq_5_a: 'نعم، بنقرة واحدة وبدون التزام.',
  modal_login_title: 'مرحباً بعودتك',
  modal_signup_title: 'أنشئ حسابك',
  modal_login_sub: 'أدخل بياناتك للدخول إلى لوحة التحكم.',
  modal_signup_sub: 'املأ بياناتك لبدء فترة التجريب المجانية لمدة 14 يوماً.',
  forgot_title: 'إعادة تعيين كلمة المرور',
  forgot_sub: 'سنرسل لك رابطاً آمناً.',
  account_type_label: 'نوع الحساب',
  type_restaurant: 'صاحب مطعم',
  type_client: 'زبون / عميل',
  email_label: 'البريد الإلكتروني',
  pass_label: 'كلمة المرور',
  pass_confirm_label: 'تأكيد كلمة المرور',
  name_label: 'اسم المطعم',
  country_label: 'البلد',
  currency_label: 'العملة',
  timezone_label: 'الوقت المحلي',
  fullname_label: 'الاسم الكامل',
  mobile_label: 'رقم الهاتف / واتساب',
  preferred_lang_label: 'اللغة المفضلة',
  submit_login: 'الدخول للوحة التحكم',
  submit_signup: 'إتمام التسجيل',
  check_email: 'تم إنشاء الحساب! أكّد بريدك ثم سجّل الدخول لحفظ البيانات.',
  success_signup: 'تم إنشاء الحساب وحفظ البيانات!',
  success_login: 'تم تسجيل الدخول!',
  cookie_text: 'نستخدم الكوكيز لتحسين تجربتك.',
  cookie_accept: 'موافق',
  cookie_decline: 'رفض',
  back_to_top: 'للأعلى',
  theme_toggle: 'تبديل المظهر',
  close: 'إغلاق',
  menu: 'القائمة',
  mock_dashboard: 'لوحة التحكم',
  mock_today: 'نظرة اليوم',
  mock_live: 'مباشر',
  mock_updated: 'محدّث الآن',
  mock_revenue: 'الإيراد',
  mock_orders: 'الطلبات',
  mock_foodcost: 'تكلفة الطعام',
  footer_text: 'نظام AIOR المتكامل للمطاعم والسلاسل العصرية.',
  footer_rights: 'جميع الحقوق محفوظة.',
  footer_product: 'المنتج',
  footer_company: 'الشركة',
  footer_legal: 'قانوني',
};

const es: Shape = {
  ...en,
  nav_features: 'Módulos',
  nav_platform: 'Plataforma',
  nav_pricing: 'Precios',
  nav_faq: 'FAQ',
  login: 'Iniciar sesión',
  signup: 'Prueba 14 días',
  hero_title_1: 'Administra todo tu restaurante',
  hero_title_2: 'desde una sola plataforma.',
  hero_desc:
    'Controla márgenes, turnos y experiencia del cliente: POS de alta velocidad, inventario en tiempo real, P&L en vivo, finanzas y proveedores junto con una app para menús, reservas y fidelidad.',
  hero_cta: 'Prueba gratis 14 días',
  hero_demo: 'Explorar módulos',
  trust_label: 'Restaurantes activos en AIOR',
  feat_title: 'All in one platforme',
  plat_title: 'Tres apps en un sistema',
  plat_resto_title: 'Para tu restaurante',
  plat_resto_1: 'POS, inventario, P&L en vivo y finanzas',
  plat_resto_2: 'Gestión de equipo, roles y facturas de proveedores',
  plat_resto_3: 'Constructor de menús, multisucursal y precios',
  pricing_title: '14 días gratis, luego $99 / mes',
  pricing_subtitle:
    'Prueba AIOR gratis durante 14 días; después el precio es de $99 al mes.',
  popular: 'Prueba 14 días',
  price_amount: '$99',
  per_month: 'al mes tras 14 días de prueba gratis',
  custom_service_title: '¿Solo necesitas un servicio?',
  custom_service_desc:
    'Los restaurantes que quieran activar solo un servicio específico deben escribir al propietario por WhatsApp para verificar.',
  custom_service_cta: 'Escribir por WhatsApp',
  faq_4_q: '¿Cuánto dura la prueba y cuál es el precio después?',
  faq_4_a:
    'La prueba gratuita dura 14 días y luego la suscripción cuesta $99 al mes.',
  modal_login_title: 'Bienvenido',
  modal_signup_title: 'Crea tu cuenta',
  account_type_label: 'Tipo de cuenta',
  type_restaurant: 'Propietario',
  type_client: 'Cliente',
  email_label: 'Correo',
  pass_label: 'Contraseña',
  pass_confirm_label: 'Confirmar contraseña',
  name_label: 'Nombre del restaurante',
  country_label: 'País',
  currency_label: 'Moneda',
  timezone_label: 'Zona horaria local',
  fullname_label: 'Nombre completo',
  mobile_label: 'Móvil / WhatsApp',
  preferred_lang_label: 'Idioma',
  submit_login: 'Entrar',
  submit_signup: 'Completar registro',
  check_email: '¡Cuenta creada! Confirma tu correo e inicia sesión.',
  success_signup: '¡Cuenta creada y guardada!',
  success_login: '¡Sesión iniciada!',
};

const locales = { en, fr, ru, ar, es };
type Language = keyof typeof locales;
type TranslationKey = keyof typeof en;

const LANGS: { code: Language; label: string; short: string; flag: string }[] = [
  { code: 'en', label: 'English', short: 'EN', flag: '🇺🇸' },
  { code: 'ar', label: 'العربية', short: 'AR', flag: '🇸🇦' },
  { code: 'fr', label: 'Français', short: 'FR', flag: '🇫🇷' },
  { code: 'es', label: 'Español', short: 'ES', flag: '🇪🇸' },
  { code: 'ru', label: 'Русский', short: 'RU', flag: '🇷🇺' },
];

const isRtl = (l: Language) => l === 'ar';
type T = (k: TranslationKey) => string;

/* ============================================================
   PENDING SIGNUP DRAFT (FOR EMAIL-CONFIRMATION FLOW)
   ============================================================ */
type Mode = 'none' | 'login' | 'signup' | 'forgot';
type AccountType = 'restaurant' | 'client' | 'AIOR_Owner';
type SignupAccountType = 'restaurant' | 'client';

interface PendingSignupDraft {
  email: string;
  accountType: SignupAccountType;
  fullName: string;
  mobile: string;
  restaurantName: string;
  countryCode: string;
  currencyCode: string;
  timezone: string;
  preferredLang: Language;
  trialEndsAt?: string;
}

const DRAFT_STORAGE_KEY = 'aior_pending_signup_draft';

function savePendingDraft(draft: PendingSignupDraft) {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // ignore
  }
}

function loadPendingDraft(email: string): PendingSignupDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingSignupDraft;
    if (parsed.email?.toLowerCase() === email.trim().toLowerCase()) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function clearPendingDraft() {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/* ============================================================
   PROFILE & OWNER IDENTITY CHECK (public.profiles)
   ============================================================ */
const OWNER_EMAILS = new Set(
  (process.env.NEXT_PUBLIC_AIOR_OWNER_EMAIL ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

function normalizeAccountType(value: unknown): AccountType {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'aior_owner') return 'AIOR_Owner';
    if (normalized === 'client') return 'client';
  }
  return 'restaurant';
}

function isPlatformOwnerIdentity(
  profile: ProfileRow | null,
  authEmail?: string | null
): boolean {
  if (profile?.id === PLATFORM_OWNER_PROFILE_ID) return true;
  if (profile && normalizeAccountType(profile.account_type) === 'AIOR_Owner') {
    return true;
  }
  const normalizedAuthEmail = authEmail?.trim().toLowerCase() ?? '';
  const normalizedProfileEmail = profile?.email?.trim().toLowerCase() ?? '';
  if (OWNER_EMAILS.size > 0) {
    if (
      (normalizedAuthEmail && OWNER_EMAILS.has(normalizedAuthEmail)) ||
      (normalizedProfileEmail && OWNER_EMAILS.has(normalizedProfileEmail))
    ) {
      return true;
    }
  }
  return false;
}

async function getProfileRecord(
  supabase: SupabaseClient,
  userId: string
): Promise<ProfileRow | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(
      'id, email, full_name, mobile_number, account_type, user_id_code, preferred_language'
    )
    .eq('id', userId)
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return data as ProfileRow;
}

/* ============================================================
   CUSTOM HOOKS (HYDRATION SAFE)
   ============================================================ */
function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted;
}

function useInView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return { ref, inView };
}

function useCounter(
  target: number,
  start: boolean,
  decimals = 0,
  duration = 1400
) {
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (!start) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setVal(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      setVal(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, start, duration]);

  return val.toFixed(decimals);
}

function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    try {
      const saved = localStorage.getItem('theme');
      if (saved === 'light' || saved === 'dark') {
        setTheme(saved);
        document.documentElement.classList.toggle('dark', saved === 'dark');
      } else {
        document.documentElement.classList.add('dark');
      }
    } catch {
      document.documentElement.classList.add('dark');
    }
  }, []);

  const toggle = useCallback(() => {
    setTheme((t) => {
      const next = t === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('theme', next);
      } catch {
        // ignore
      }
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  }, []);

  return { theme, toggle };
}

function useScrollProgress() {
  const [p, setP] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      setP(max > 0 ? Math.min(100, Math.max(0, (h.scrollTop / max) * 100)) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return p;
}

function useScrolled(threshold = 600) {
  const [s, setS] = useState(false);

  useEffect(() => {
    const onScroll = () => setS(window.scrollY > threshold);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold]);

  return s;
}

function useLockBody(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [active]);
}

function useFocusTrap<T extends HTMLElement>(active: boolean) {
  const ref = useRef<T>(null);

  useEffect(() => {
    if (!active) return;
    const el = ref.current;
    if (!el) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const sel =
      'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])';
    const nodes = () =>
      Array.from(el.querySelectorAll<HTMLElement>(sel)).filter(
        (n) => n.offsetParent !== null
      );
    nodes()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const list = nodes();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
    };
  }, [active]);

  return ref;
}

function passwordStrength(pw: string): 1 | 2 | 3 | 4 {
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw) && pw.length >= 10) s++;
  return Math.max(1, Math.min(s, 4)) as 1 | 2 | 3 | 4;
}

/* ============================================================
   RESTAURANTS MARQUEE (LEFT -> RIGHT FROM SUPABASE)
   ============================================================ */
function RestaurantsMarquee({
  restaurants,
  loading,
  label,
  emptyText,
}: {
  restaurants: PublicRestaurantTickerItem[];
  loading: boolean;
  label: string;
  emptyText: string;
}) {
  const repeatedItems = useMemo(() => {
    if (!restaurants.length) return [];
    const minCount = 10;
    const base = [...restaurants];
    while (base.length < minCount) {
      base.push(...restaurants);
    }
    return [...base, ...base];
  }, [restaurants]);

  return (
    <div className="mt-10 sm:mt-14 w-full min-w-0">
      <p className="text-[10px] sm:text-[11px] uppercase tracking-[0.14em] font-bold text-[rgb(var(--muted))] leading-[1.6] text-center mb-4">
        {label}
      </p>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-4 text-xs text-[rgb(var(--muted))]">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-500" aria-hidden />
        </div>
      ) : restaurants.length === 0 ? (
        <p className="text-center text-xs text-[rgb(var(--muted))] py-2">
          {emptyText}
        </p>
      ) : (
        <div
          dir="ltr"
          className="relative w-full overflow-hidden rounded-2xl border border-[rgb(var(--line)/0.1)] bg-[rgb(var(--panel)/0.65)] py-3 [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]"
        >
          <div className="aior-marquee-ltr flex w-max items-center gap-3 px-2 hover:[animation-play-state:paused]">
            {repeatedItems.map((item, idx) => {
              const flag = getCountryFlagEmoji(item.country_code);
              const countryLabel = getCountryDisplayLabel(item.country_code);
              return (
                <div
                  key={`${item.id}-${idx}`}
                  className="flex items-center gap-2.5 shrink-0 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] px-3.5 py-2 shadow-sm"
                >
                  {item.logo_url ? (
                    <img
                      src={item.logo_url}
                      alt={item.name}
                      className="w-7 h-7 rounded-lg object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-lg bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center shrink-0">
                      <UtensilsCrossed
                        className="w-3.5 h-3.5 text-indigo-400"
                        aria-hidden
                      />
                    </div>
                  )}

                  <div className="text-left min-w-0">
                    <div className="text-xs font-black text-[rgb(var(--fg))] leading-tight whitespace-nowrap">
                      {item.name}
                    </div>
                    <div className="text-[10px] text-[rgb(var(--muted))] font-semibold leading-tight whitespace-nowrap flex items-center gap-1 mt-0.5">
                      <span aria-hidden>{flag}</span>
                      <span>{countryLabel}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   UI PRIMITIVES
   ============================================================ */
const inputBase =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl py-2.5 sm:py-3 ps-10 sm:ps-11 pe-4 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/70 focus:outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition';
const iconCls =
  'absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 opacity-55 pointer-events-none';

function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const { ref, inView } = useInView<HTMLDivElement>();
  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`min-w-0 transition-all duration-700 ease-out ${
        inView ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
      } ${className}`}
    >
      {children}
    </div>
  );
}

function Counter({
  to,
  decimals = 0,
  suffix = '',
  label,
}: {
  to: number;
  decimals?: number;
  suffix?: string;
  label: string;
}) {
  const { ref, inView } = useInView<HTMLDivElement>();
  const val = useCounter(to, inView, decimals);
  return (
    <div ref={ref} className="text-center px-1 min-w-0">
      <div className="text-2xl sm:text-4xl font-black bg-gradient-to-b from-[rgb(var(--fg))] to-[rgb(var(--muted))] bg-clip-text text-transparent tabular-nums leading-[1.2]">
        {val}
        {suffix}
      </div>
      <div className="text-[11px] sm:text-xs text-[rgb(var(--muted))] font-bold mt-1.5 leading-[1.4] break-words">
        {label}
      </div>
    </div>
  );
}

function LangSwitcher({
  lang,
  setLang,
}: {
  lang: Language;
  setLang: (l: Language) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-1 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--fg))] text-[11px] sm:text-xs font-bold rounded-xl px-2 sm:px-2.5 py-2 sm:py-2.5 hover:border-[rgb(var(--line)/0.3)] transition cursor-pointer"
      >
        <Globe className="w-3.5 h-3.5 opacity-65 shrink-0" aria-hidden />
        <span>{LANGS.find((l) => l.code === lang)?.short}</span>
        <ChevronDown
          className={`w-3 h-3 opacity-65 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden
        />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute end-0 mt-2 w-44 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-2xl p-1.5 shadow-2xl z-50"
        >
          {LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              role="menuitem"
              onClick={() => {
                setLang(l.code);
                setOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                lang === l.code
                  ? 'bg-indigo-500/15 text-indigo-500'
                  : 'text-[rgb(var(--muted))] hover:bg-[rgb(var(--panel-2))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <span className="text-sm shrink-0" aria-hidden>
                {l.flag}
              </span>
              <span className="truncate">{l.label}</span>
              {lang === l.code && (
                <Check className="w-3.5 h-3.5 ms-auto shrink-0" aria-hidden />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ThemeToggle({
  theme,
  toggle,
  label,
}: {
  theme: 'light' | 'dark';
  toggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
    >
      {theme === 'dark' ? (
        <Sun className="w-4 h-4" aria-hidden />
      ) : (
        <Moon className="w-4 h-4" aria-hidden />
      )}
    </button>
  );
}

function FAQItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border border-[rgb(var(--line)/0.1)] rounded-2xl overflow-hidden bg-[rgb(var(--panel))]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 p-4 sm:p-5 text-start cursor-pointer"
      >
        <span className="flex items-start gap-3 text-xs sm:text-sm font-bold text-[rgb(var(--fg))] leading-[1.5] break-words min-w-0">
          <HelpCircle
            className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5"
            aria-hidden
          />
          <span>{q}</span>
        </span>
        {open ? (
          <Minus className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden />
        ) : (
          <Plus className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden />
        )}
      </button>
      {open && (
        <p className="px-4 sm:px-5 pb-4 sm:pb-5 ps-11 sm:ps-12 text-xs sm:text-[13px] text-[rgb(var(--muted))] leading-[1.7] break-words">
          {a}
        </p>
      )}
    </div>
  );
}

function CookieBanner({ t, mounted }: { t: T; mounted: boolean }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!mounted) return;
    try {
      if (!localStorage.getItem('cookie-ok')) setVisible(true);
    } catch {
      setVisible(false);
    }
  }, [mounted]);

  if (!mounted || !visible) return null;

  const close = (v: string) => {
    try {
      localStorage.setItem('cookie-ok', v);
    } catch {
      // ignore
    }
    setVisible(false);
  };

  return (
    <div className="fixed bottom-20 sm:bottom-5 inset-x-0 z-30 px-3 sm:px-4 pointer-events-none">
      <div className="pointer-events-auto max-w-2xl mx-auto bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-2xl shadow-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row items-center gap-3">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <Cookie className="w-5 h-5 text-indigo-500 shrink-0" aria-hidden />
          <p className="text-xs text-[rgb(var(--muted))] text-start leading-[1.5] break-words">
            {t('cookie_text')}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={() => close('declined')}
            className="text-xs font-bold text-[rgb(var(--muted))] px-3 py-2 rounded-xl hover:text-[rgb(var(--fg))] cursor-pointer"
          >
            {t('cookie_decline')}
          </button>
          <button
            type="button"
            onClick={() => close('accepted')}
            className="text-xs font-black bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-xl cursor-pointer"
          >
            {t('cookie_accept')}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  icon,
  children,
}: {
  id: string;
  label: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5 leading-[1.4]"
      >
        {label}
      </label>
      <div className="relative">
        {icon}
        {children}
      </div>
    </div>
  );
}

/* ============================================================
   AUTH MODAL (CONNECTED TO public.profiles, public.restaurants & public.clients)
   ============================================================ */
const mapError = (msg: string): TranslationKey => {
  if (/invalid login/i.test(msg)) return 'err_bad_credentials';
  if (/already registered/i.test(msg)) return 'err_email_used';
  if (/email not confirmed/i.test(msg)) return 'err_email_unconfirmed';
  if (/valid email/i.test(msg)) return 'err_email_invalid';
  if (/rate limit|too many/i.test(msg)) return 'err_too_many';
  if (/network|fetch/i.test(msg)) return 'err_network';
  if (/at least|password/i.test(msg)) return 'err_pass_short';
  return 'err_generic';
};

function buildSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${base || 'restaurant'}-${suffix}`;
}

function AuthModal({
  mode,
  setMode,
  lang,
  setLang,
  t,
  onRestaurantSynced,
}: {
  mode: Mode;
  setMode: (m: Mode) => void;
  lang: Language;
  setLang: (l: Language) => void;
  t: T;
  onRestaurantSynced?: () => void;
}) {
  const router = useRouter();
  const open = mode !== 'none';
  useLockBody(open);
  const trapRef = useFocusTrap<HTMLDivElement>(open);

  const [loading, setLoading] = useState(false);
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null);
  const [successKey, setSuccessKey] = useState<TranslationKey | null>(null);
  const [loginCountdown, setLoginCountdown] = useState<number | null>(null);

  const [accountType, setAccountType] = useState<SignupAccountType>('restaurant');
  const [showPass, setShowPass] = useState(false);
  const [agree, setAgree] = useState(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [restaurantName, setRestaurantName] = useState('');

  const [countryCode, setCountryCode] = useState('US');
  const [customCountry, setCustomCountry] = useState('');
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [customCurrency, setCustomCurrency] = useState('');
  const [timezone, setTimezone] = useState('America/New_York');
  const [customTimezone, setCustomTimezone] = useState('');

  const preserveEmailForNextModeRef = useRef<string | null>(null);

  useEffect(() => {
    setErrorKey(null);
    setSuccessKey(null);
    setLoginCountdown(null);
    setShowPass(false);

    const carriedEmail = preserveEmailForNextModeRef.current;
    preserveEmailForNextModeRef.current = null;

    if (mode === 'signup') {
      setEmail('');
      setPassword('');
      setConfirm('');
      setFullName('');
      setMobile('');
      setRestaurantName('');
      setCountryCode('US');
      setCustomCountry('');
      setCurrencyCode('USD');
      setCustomCurrency('');
      setTimezone('America/New_York');
      setCustomTimezone('');
      setAccountType('restaurant');
      setAgree(true);
    } else if (mode === 'login') {
      setEmail(carriedEmail ?? '');
      setPassword('');
      setConfirm('');
    } else if (mode === 'forgot') {
      setEmail('');
      setPassword('');
      setConfirm('');
    }
  }, [mode]);

  useEffect(() => {
    if (!open || mode !== 'signup' || successKey !== 'check_email') return;
    setLoginCountdown(3);
    const interval = window.setInterval(() => {
      setLoginCountdown((prev) => (prev === null || prev <= 1 ? 0 : prev - 1));
    }, 1000);
    const timeout = window.setTimeout(() => {
      preserveEmailForNextModeRef.current = email.trim();
      setMode('login');
    }, 3000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [open, mode, successKey, email, setMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMode('none');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, setMode]);

  const handleCountryChange = (nextCode: string) => {
    setCountryCode(nextCode);
    if (nextCode === CUSTOM_VALUE) {
      setCurrencyCode(CUSTOM_VALUE);
      setTimezone(CUSTOM_VALUE);
      return;
    }
    const matched = WORLD_COUNTRIES.find((c) => c.code === nextCode);
    if (matched) {
      setCurrencyCode(matched.currency);
      setTimezone(matched.timezone);
    }
  };

  const resolveCountryValue = () =>
    countryCode === CUSTOM_VALUE
      ? customCountry.trim().toUpperCase().slice(0, 10) || 'US'
      : countryCode;

  const resolveCurrencyValue = () =>
    currencyCode === CUSTOM_VALUE
      ? customCurrency.trim().toUpperCase().slice(0, 10) || 'USD'
      : currencyCode;

  const resolveTimezoneValue = () =>
    timezone === CUSTOM_VALUE ? customTimezone.trim() || 'UTC' : timezone;

  const syncUserRecord = async (
    supabase: SupabaseClient,
    user: { id: string; email?: string | null },
    payload: PendingSignupDraft
  ) => {
    const profileCheck = await getProfileRecord(supabase, user.id);
    if (isPlatformOwnerIdentity(profileCheck, user.email)) {
      clearPendingDraft();
      setMode('none');
      router.push('/billing');
      return;
    }

    const validLang: Language = locales[payload.preferredLang]
      ? payload.preferredLang
      : 'en';
    const cleanPhone = payload.mobile.trim() || null;

    if (payload.accountType === 'restaurant') {
      const cleanName = payload.restaurantName.trim() || 'My Restaurant';
      const trialEndIso = payload.trialEndsAt || getTrialEndIso(TRIAL_DAYS);

      const { data: existingResto, error: fetchErr } = await supabase
        .from('restaurants')
        .select('id')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (fetchErr) throw fetchErr;

      if (existingResto?.id) {
        const { error: updErr } = await supabase
          .from('restaurants')
          .update({
            name: cleanName,
            country_code: payload.countryCode,
            currency_code: payload.currencyCode,
            timezone: payload.timezone,
            whatsapp_phone: cleanPhone,
            preferred_language: validLang,
          })
          .eq('id', existingResto.id)
          .eq('owner_id', user.id);

        if (updErr) throw updErr;
        onRestaurantSynced?.();
        setMode('none');
        router.push(`/admin/${existingResto.id}`);
        return;
      }

      const { data: createdResto, error: insErr } = await supabase
        .from('restaurants')
        .insert({
          owner_id: user.id,
          slug: buildSlug(cleanName),
          name: cleanName,
          country_code: payload.countryCode,
          currency_code: payload.currencyCode,
          timezone: payload.timezone,
          whatsapp_phone: cleanPhone,
          preferred_language: validLang,
          subscription_status: 'paid',
          subscription_expires_at: trialEndIso,
          grace_period_started_at: trialEndIso,
          last_paid_at: trialEndIso,
        })
        .select('id')
        .single();

      if (insErr) throw insErr;
      onRestaurantSynced?.();
      setMode('none');
      router.push(`/admin/${createdResto.id}`);
      return;
    }

    const { data: clientRow, error: clientErr } = await supabase
      .from('clients')
      .upsert(
        {
          user_id: user.id,
          full_name: payload.fullName.trim() || null,
          mobile_number: cleanPhone,
          preferred_language: validLang,
        },
        { onConflict: 'user_id' }
      )
      .select('id')
      .single();

    if (clientErr) throw clientErr;
    setMode('none');
    router.push(`/client/${clientRow.id}`);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorKey(null);
    setSuccessKey(null);
    setLoginCountdown(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) return setErrorKey('err_email_invalid');

    if (mode === 'signup') {
      if (password.length < 8) return setErrorKey('err_pass_short');
      if (password !== confirm) return setErrorKey('err_pass_mismatch');
      if (!agree) return setErrorKey('err_terms');
    }

    const supabase = getSupabaseClient();
    if (!supabase) return setErrorKey('err_service_unconfigured');

    setLoading(true);
    try {
      if (mode === 'signup') {
        const finalCountry = resolveCountryValue();
        const finalCurrency = resolveCurrencyValue();
        const finalTimezone = resolveTimezoneValue();
        const cleanRestoName = restaurantName.trim() || 'My Restaurant';
        const trialEndIso = getTrialEndIso(TRIAL_DAYS);

        const draft: PendingSignupDraft = {
          email: trimmedEmail,
          accountType,
          fullName: fullName.trim(),
          mobile: mobile.trim(),
          restaurantName: cleanRestoName,
          countryCode: finalCountry,
          currencyCode: finalCurrency,
          timezone: finalTimezone,
          preferredLang: lang,
          trialEndsAt: trialEndIso,
        };

        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: {
              full_name: draft.fullName,
              mobile_number: draft.mobile,
              account_type: draft.accountType,
              preferred_language: draft.preferredLang,
              restaurant_name:
                draft.accountType === 'restaurant' ? draft.restaurantName : null,
              country_code: draft.countryCode,
              currency_code: draft.currencyCode,
              timezone: draft.timezone,
              trial_ends_at: trialEndIso,
            },
          },
        });
        if (error) throw error;

        if (!data.session) {
          savePendingDraft(draft);
          setSuccessKey('check_email');
        } else if (data.user) {
          setSuccessKey('success_signup');
          await syncUserRecord(supabase, data.user, draft);
        }
      } else if (mode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) throw error;

        if (data.user) {
          const profile = await getProfileRecord(supabase, data.user.id);
          const ownerDetected = isPlatformOwnerIdentity(profile, data.user.email);

          if (ownerDetected) {
            clearPendingDraft();
            setSuccessKey('success_login');
            setMode('none');
            router.push('/billing');
            return;
          }

          const profileType = profile
            ? normalizeAccountType(profile.account_type)
            : null;
          const savedDraft = loadPendingDraft(trimmedEmail);
          const meta = data.user.user_metadata ?? {};
          const normalizedMetaType = normalizeAccountType(meta.account_type);
          const resolvedType: SignupAccountType =
            profileType === 'client' || profileType === 'restaurant'
              ? profileType
              : savedDraft?.accountType ??
                (normalizedMetaType === 'client' ? 'client' : 'restaurant');

          const draftToSync: PendingSignupDraft = savedDraft ?? {
            email: profile?.email ?? data.user.email ?? trimmedEmail,
            accountType: resolvedType,
            fullName:
              profile?.full_name ||
              (typeof meta.full_name === 'string' ? meta.full_name : ''),
            mobile:
              profile?.mobile_number ||
              (typeof meta.mobile_number === 'string'
                ? meta.mobile_number
                : ''),
            restaurantName:
              typeof meta.restaurant_name === 'string' &&
              meta.restaurant_name.trim()
                ? meta.restaurant_name.trim()
                : 'My Restaurant',
            countryCode:
              typeof meta.country_code === 'string' ? meta.country_code : 'US',
            currencyCode:
              typeof meta.currency_code === 'string'
                ? meta.currency_code
                : 'USD',
            timezone:
              typeof meta.timezone === 'string'
                ? meta.timezone
                : 'America/New_York',
            preferredLang:
              profile?.preferred_language &&
              locales[profile.preferred_language as Language]
                ? (profile.preferred_language as Language)
                : typeof meta.preferred_language === 'string' &&
                  locales[meta.preferred_language as Language]
                ? (meta.preferred_language as Language)
                : lang,
            trialEndsAt:
              typeof meta.trial_ends_at === 'string'
                ? meta.trial_ends_at
                : getTrialEndIso(TRIAL_DAYS),
          };

          setSuccessKey('success_login');
          await syncUserRecord(supabase, data.user, draftToSync);
          clearPendingDraft();
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(
          trimmedEmail,
          { redirectTo: `${window.location.origin}/auth/reset` }
        );
        if (error) throw error;
        setSuccessKey('reset_sent');
      }
    } catch (err) {
      setErrorKey(mapError((err as { message?: string })?.message ?? ''));
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  const strength = passwordStrength(password);
  const sLabels: TranslationKey[] = [
    'strength_weak',
    'strength_fair',
    'strength_good',
    'strength_strong',
  ];
  const sColors = [
    'bg-rose-500',
    'bg-amber-500',
    'bg-yellow-400',
    'bg-emerald-500',
  ];
  const ModalHeaderIcon =
    mode === 'login' ? LogIn : mode === 'signup' ? UserPlus : KeyRound;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
      onClick={() => setMode('none')}
    >
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-label={
          mode === 'login'
            ? t('modal_login_title')
            : mode === 'signup'
            ? t('modal_signup_title')
            : t('forgot_title')
        }
        onClick={(e) => e.stopPropagation()}
        className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 sm:p-7 relative shadow-2xl max-h-[90dvh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={() => setMode('none')}
          aria-label={t('close')}
          className="absolute top-4 end-4 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] bg-[rgb(var(--panel-2))] w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden />
        </button>

        {mode === 'forgot' && (
          <button
            type="button"
            onClick={() => setMode('login')}
            className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] mb-4 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" aria-hidden />
            <span>{t('back_to_login')}</span>
          </button>
        )}

        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center mb-4 shadow-lg shadow-indigo-600/30">
          <ModalHeaderIcon
            className="w-5 h-5 sm:w-6 sm:h-6 text-white"
            aria-hidden
          />
        </div>

        <h3 className="text-lg sm:text-xl font-black text-[rgb(var(--fg))] mb-1 leading-[1.3]">
          {mode === 'login'
            ? t('modal_login_title')
            : mode === 'signup'
            ? t('modal_signup_title')
            : t('forgot_title')}
        </h3>
        <p className="text-xs text-[rgb(var(--muted))] mb-5 leading-[1.55]">
          {mode === 'login'
            ? t('modal_login_sub')
            : mode === 'signup'
            ? t('modal_signup_sub')
            : t('forgot_sub')}
        </p>

        <form onSubmit={submit} className="space-y-3.5">
          {mode === 'signup' && (
            <>
              <div>
                <label
                  htmlFor="lang"
                  className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5 leading-[1.4]"
                >
                  {t('preferred_lang_label')}
                </label>
                <div className="relative">
                  <Globe className={iconCls} aria-hidden />
                  <select
                    id="lang"
                    value={lang}
                    onChange={(e) => setLang(e.target.value as Language)}
                    className={`${inputBase} appearance-none cursor-pointer`}
                  >
                    {LANGS.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.flag} {l.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="absolute end-3.5 top-1/2 -translate-y-1/2 w-4 h-4 opacity-55 pointer-events-none"
                    aria-hidden
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5 leading-[1.4]">
                  {t('account_type_label')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['restaurant', 'client'] as const).map((type) => {
                    const TypeIcon = type === 'restaurant' ? Building2 : User;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setAccountType(type)}
                        aria-pressed={accountType === type}
                        className={`py-2.5 px-2.5 rounded-xl text-xs font-bold border transition cursor-pointer leading-[1.35] break-words flex items-center justify-center gap-1.5 min-w-0 ${
                          accountType === type
                            ? 'bg-indigo-600 border-indigo-500 text-white'
                            : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                        }`}
                      >
                        <TypeIcon
                          className="w-3.5 h-3.5 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">
                          {type === 'restaurant'
                            ? t('type_restaurant')
                            : t('type_client')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {accountType === 'restaurant' && (
                <>
                  <Field
                    id="resto"
                    label={t('name_label')}
                    icon={<Building2 className={iconCls} aria-hidden />}
                  >
                    <input
                      id="resto"
                      required
                      value={restaurantName}
                      onChange={(e) => setRestaurantName(e.target.value)}
                      placeholder="La Table d'Or"
                      className={inputBase}
                      autoComplete="organization"
                    />
                  </Field>

                  <div className="space-y-2">
                    <Field
                      id="country"
                      label={t('country_label')}
                      icon={<Globe className={iconCls} aria-hidden />}
                    >
                      <select
                        id="country"
                        value={countryCode}
                        onChange={(e) => handleCountryChange(e.target.value)}
                        className={`${inputBase} appearance-none cursor-pointer`}
                      >
                        {WORLD_COUNTRIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                        <option value={CUSTOM_VALUE}>
                          {t('custom_option')}
                        </option>
                      </select>
                      <ChevronDown
                        className="absolute end-3.5 top-1/2 -translate-y-1/2 w-4 h-4 opacity-55 pointer-events-none"
                        aria-hidden
                      />
                    </Field>
                    {countryCode === CUSTOM_VALUE && (
                      <input
                        type="text"
                        required
                        value={customCountry}
                        onChange={(e) => setCustomCountry(e.target.value)}
                        placeholder={t('custom_country_placeholder')}
                        className={inputBase.replace(
                          'ps-10 sm:ps-11',
                          'ps-3.5'
                        )}
                      />
                    )}
                  </div>

                  <div className="space-y-2">
                    <Field
                      id="currency"
                      label={t('currency_label')}
                      icon={<Coins className={iconCls} aria-hidden />}
                    >
                      <select
                        id="currency"
                        value={currencyCode}
                        onChange={(e) => setCurrencyCode(e.target.value)}
                        className={`${inputBase} appearance-none cursor-pointer`}
                      >
                        {WORLD_CURRENCIES.map((curr) => (
                          <option key={curr.code} value={curr.code}>
                            {curr.label}
                          </option>
                        ))}
                        <option value={CUSTOM_VALUE}>
                          {t('custom_option')}
                        </option>
                      </select>
                      <ChevronDown
                        className="absolute end-3.5 top-1/2 -translate-y-1/2 w-4 h-4 opacity-55 pointer-events-none"
                        aria-hidden
                      />
                    </Field>
                    {currencyCode === CUSTOM_VALUE && (
                      <input
                        type="text"
                        required
                        value={customCurrency}
                        onChange={(e) => setCustomCurrency(e.target.value)}
                        placeholder={t('custom_currency_placeholder')}
                        className={inputBase.replace(
                          'ps-10 sm:ps-11',
                          'ps-3.5'
                        )}
                      />
                    )}
                  </div>

                  <div className="space-y-2">
                    <Field
                      id="timezone"
                      label={t('timezone_label')}
                      icon={<Timer className={iconCls} aria-hidden />}
                    >
                      <select
                        id="timezone"
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                        className={`${inputBase} appearance-none cursor-pointer`}
                      >
                        {WORLD_TIMEZONES.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                        <option value={CUSTOM_VALUE}>
                          {t('custom_option')}
                        </option>
                      </select>
                      <ChevronDown
                        className="absolute end-3.5 top-1/2 -translate-y-1/2 w-4 h-4 opacity-55 pointer-events-none"
                        aria-hidden
                      />
                    </Field>
                    {timezone === CUSTOM_VALUE && (
                      <input
                        type="text"
                        required
                        value={customTimezone}
                        onChange={(e) => setCustomTimezone(e.target.value)}
                        placeholder={t('custom_timezone_placeholder')}
                        className={inputBase.replace(
                          'ps-10 sm:ps-11',
                          'ps-3.5'
                        )}
                      />
                    )}
                  </div>
                </>
              )}

              <Field
                id="fullname"
                label={t('fullname_label')}
                icon={<User className={iconCls} aria-hidden />}
              >
                <input
                  id="fullname"
                  required={accountType === 'client'}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="John Doe"
                  className={inputBase}
                  autoComplete="name"
                />
              </Field>
            </>
          )}

          <Field
            id="email"
            label={t('email_label')}
            icon={<Mail className={iconCls} aria-hidden />}
          >
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@example.com"
              className={inputBase}
              autoComplete="email"
            />
          </Field>

          {mode === 'signup' && (
            <Field
              id="mobile"
              label={t('mobile_label')}
              icon={<Phone className={iconCls} aria-hidden />}
            >
              <input
                id="mobile"
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="+1 555 000 0000"
                className={inputBase}
                autoComplete="tel"
                inputMode="tel"
              />
            </Field>
          )}

          {mode !== 'forgot' && (
            <div>
              <label
                htmlFor="pw"
                className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5 leading-[1.4]"
              >
                {t('pass_label')}
              </label>
              <div className="relative">
                <Lock className={iconCls} aria-hidden />
                <input
                  id="pw"
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={`${inputBase} pe-11`}
                  autoComplete={
                    mode === 'login' ? 'current-password' : 'new-password'
                  }
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  aria-label="Toggle password"
                  className="absolute end-3.5 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100 cursor-pointer"
                >
                  {showPass ? (
                    <EyeOff className="w-4 h-4" aria-hidden />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden />
                  )}
                </button>
              </div>
              {mode === 'signup' && password && (
                <div className="mt-2 flex items-center gap-2">
                  <div className="flex-1 h-1 rounded-full bg-[rgb(var(--line)/0.15)] overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        sColors[strength - 1]
                      }`}
                      style={{ width: `${(strength / 4) * 100}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-bold text-[rgb(var(--muted))] shrink-0">
                    {t(sLabels[strength - 1])}
                  </span>
                </div>
              )}
            </div>
          )}

          {mode === 'signup' && (
            <Field
              id="pw2"
              label={t('pass_confirm_label')}
              icon={<KeyRound className={iconCls} aria-hidden />}
            >
              <input
                id="pw2"
                type="password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="••••••••"
                className={inputBase}
                autoComplete="new-password"
              />
            </Field>
          )}

          {mode === 'login' && (
            <div className="text-end">
              <button
                type="button"
                onClick={() => setMode('forgot')}
                className="text-[11px] font-bold text-indigo-500 hover:underline cursor-pointer"
              >
                {t('forgot_link')}
              </button>
            </div>
          )}

          {mode === 'signup' && (
            <label className="flex items-start gap-2.5 text-[11px] text-[rgb(var(--muted))] cursor-pointer leading-[1.5]">
              <input
                type="checkbox"
                checked={agree}
                onChange={(e) => setAgree(e.target.checked)}
                className="mt-0.5 accent-indigo-600 shrink-0"
              />
              <span className="break-words">
                {t('terms_agree')}{' '}
                <a href="/terms" className="text-indigo-500 hover:underline">
                  {t('terms_link')}
                </a>{' '}
                {t('and_word')}{' '}
                <a href="/privacy" className="text-indigo-500 hover:underline">
                  {t('privacy_link')}
                </a>
              </span>
            </label>
          )}

          {errorKey && (
            <div
              role="alert"
              className="flex items-start gap-2 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3.5 py-2.5"
            >
              <AlertCircle
                className="w-4 h-4 text-rose-500 shrink-0 mt-0.5"
                aria-hidden
              />
              <span className="text-[11px] text-rose-500 font-semibold leading-[1.5] break-words">
                {t(errorKey)}
              </span>
            </div>
          )}

          {successKey && (
            <div
              role="status"
              className="flex items-start gap-2 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2.5"
            >
              <CheckCircle2
                className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5"
                aria-hidden
              />
              <span className="text-[11px] text-emerald-500 font-semibold leading-[1.5] break-words">
                {t(successKey)}
                {successKey === 'check_email' && loginCountdown !== null && (
                  <span className="block mt-1 text-[10px] opacity-90 tabular-nums">
                    {t('redirecting_to_login')} {loginCountdown}
                    {t('seconds_short')}
                  </span>
                )}
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={
              loading || (mode === 'signup' && successKey === 'check_email')
            }
            className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 active:scale-95 text-white py-3.5 rounded-xl font-black text-sm transition shadow-lg shadow-indigo-600/30 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 leading-[1.3]"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
            <span>
              {mode === 'login'
                ? t('submit_login')
                : mode === 'signup'
                ? t('submit_signup')
                : t('send_reset')}
            </span>
          </button>
        </form>

        {mode !== 'forgot' && (
          <div className="mt-5 text-center text-xs text-[rgb(var(--muted))] leading-[1.5]">
            {mode === 'login' ? (
              <>
                {t('no_account_text')}{' '}
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className="text-indigo-500 font-bold hover:underline cursor-pointer"
                >
                  {t('create_one_link')}
                </button>
              </>
            ) : (
              <>
                {t('have_account_text')}{' '}
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-indigo-500 font-bold hover:underline cursor-pointer"
                >
                  {t('login_here_link')}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   MAIN LANDING PAGE
   ============================================================ */
export default function AllInOneRestaurantPlatform() {
  const mounted = useMounted();
  const [lang, setLang] = useState<Language>('en');
  const [mode, setMode] = useState<Mode>('none');
  const [mobileOpen, setMobileOpen] = useState(false);
  const { theme, toggle: toggleTheme } = useTheme();
  const rtl = isRtl(lang);

  const [restaurantsTicker, setRestaurantsTicker] = useState<
    PublicRestaurantTickerItem[]
  >([]);
  const [loadingRestaurants, setLoadingRestaurants] = useState<boolean>(true);
  const [ownerWhatsapp, setOwnerWhatsapp] = useState<string>(
    FALLBACK_OWNER_WHATSAPP
  );

  const t = useMemo<T>(
    () => (k) => locales[lang]?.[k] ?? locales.en[k] ?? k,
    [lang]
  );

  const progress = useScrollProgress();
  const showBackTop = useScrolled(600);

  const fetchRestaurantsTicker = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoadingRestaurants(false);
      return;
    }

    setLoadingRestaurants(true);
    try {
      const [restRes, ownerRes] = await Promise.all([
        supabase
          .from('restaurants')
          .select('id, name, logo_url, country_code, slug')
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('profiles')
          .select('mobile_number')
          .eq('id', PLATFORM_OWNER_PROFILE_ID)
          .maybeSingle(),
      ]);

      if (!restRes.error && restRes.data) {
        setRestaurantsTicker(restRes.data as PublicRestaurantTickerItem[]);
      }

      const phone =
        typeof ownerRes.data?.mobile_number === 'string'
          ? ownerRes.data.mobile_number.trim()
          : '';
      if (phone) {
        setOwnerWhatsapp(phone);
      }
    } finally {
      setLoadingRestaurants(false);
    }
  }, []);

  useEffect(() => {
    fetchRestaurantsTicker();
  }, [fetchRestaurantsTicker]);

  useEffect(() => {
    if (!mounted) return;
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [mounted, lang, rtl]);

  const ownerWhatsappDigits = normalizeWhatsappDigits(ownerWhatsapp);
  const ownerWhatsappHref = useMemo(() => {
    const msg = encodeURIComponent(
      'Hello AIOR Team, I would like to verify and activate a specific service for my restaurant.'
    );
    return ownerWhatsappDigits
      ? `https://wa.me/${ownerWhatsappDigits}?text=${msg}`
      : 'https://wa.me/';
  }, [ownerWhatsappDigits]);

  const stats = useMemo(
    () => [
      { to: 12, suffix: 'K+', label: 'stat_1_label' as TranslationKey },
      { to: 38, suffix: '%', label: 'stat_2_label' as TranslationKey },
      {
        to: 99.9,
        suffix: '%',
        decimals: 1,
        label: 'stat_3_label' as TranslationKey,
      },
      { to: 24, suffix: '/7', label: 'stat_4_label' as TranslationKey },
    ],
    []
  );

  const features = [
    { icon: ShoppingBag, c: 'indigo', t: 'feat_1_title', d: 'feat_1_desc' },
    { icon: Warehouse, c: 'violet', t: 'feat_2_title', d: 'feat_2_desc' },
    { icon: TrendingUp, c: 'emerald', t: 'feat_3_title', d: 'feat_3_desc' },
    { icon: UserCheck, c: 'amber', t: 'feat_4_title', d: 'feat_4_desc' },
    { icon: Receipt, c: 'pink', t: 'feat_5_title', d: 'feat_5_desc' },
    { icon: Menu, c: 'blue', t: 'feat_6_title', d: 'feat_6_desc' },
  ] as const;

  const colorMap: Record<string, string> = {
    indigo: 'bg-indigo-500/10 text-indigo-500 ring-indigo-500/20',
    violet: 'bg-violet-500/10 text-violet-500 ring-violet-500/20',
    emerald: 'bg-emerald-500/10 text-emerald-600 ring-emerald-500/20',
    amber: 'bg-amber-500/10 text-amber-600 ring-amber-500/20',
    pink: 'bg-pink-500/10 text-pink-500 ring-pink-500/20',
    blue: 'bg-blue-500/10 text-blue-500 ring-blue-500/20',
  };

  return (
    <div
      dir={mounted && rtl ? 'rtl' : 'ltr'}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip selection:bg-indigo-600 selection:text-white`}
    >
      <style>{`
        @keyframes aiorMarqueeLtr {
          0% { transform: translate3d(-50%, 0, 0); }
          100% { transform: translate3d(0%, 0, 0); }
        }
        .aior-marquee-ltr {
          animation: aiorMarqueeLtr 34s linear infinite;
          will-change: transform;
        }
        @media (prefers-reduced-motion: reduce) {
          .aior-marquee-ltr {
            animation: none;
            transform: none;
          }
        }
      `}</style>

      {/* Top Scroll Progress */}
      <div className="fixed top-0 inset-x-0 h-0.5 z-[60]" aria-hidden>
        <div
          className="h-full bg-gradient-to-r from-indigo-500 to-violet-500"
          style={{ width: `${progress}%` }}
        />
      </div>

      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:start-2 focus:z-[70] focus:bg-indigo-600 focus:text-white focus:px-4 focus:py-2 focus:rounded-lg"
      >
        {t('skip')}
      </a>

      {/* HEADER */}
      <header className="sticky top-0 z-40 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-2 min-w-0">
          <a href="#" className="flex items-center gap-2 sm:gap-3 min-w-0">
            <img
              src="/images/aior-logo.png"
              alt="AIOR Operation System"
              className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl object-contain bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-0.5 shrink-0"
            />
            <span className="text-xs sm:text-base font-black tracking-tight truncate">
              AIOR Operation System
            </span>
          </a>

          <nav className="hidden lg:flex items-center gap-8 text-[13px] font-bold text-[rgb(var(--muted))] shrink-0">
            <a
              href="#features"
              className="hover:text-[rgb(var(--fg))] transition-colors whitespace-nowrap"
            >
              {t('nav_features')}
            </a>
            <a
              href="#platform"
              className="hover:text-[rgb(var(--fg))] transition-colors whitespace-nowrap"
            >
              {t('nav_platform')}
            </a>
            <a
              href="#pricing"
              className="hover:text-[rgb(var(--fg))] transition-colors whitespace-nowrap"
            >
              {t('nav_pricing')}
            </a>
            <a
              href="#faq"
              className="hover:text-[rgb(var(--fg))] transition-colors whitespace-nowrap"
            >
              {t('nav_faq')}
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <ThemeToggle
              theme={theme}
              toggle={toggleTheme}
              label={t('theme_toggle')}
            />
            <LangSwitcher lang={lang} setLang={setLang} />
            <button
              type="button"
              onClick={() => setMode('login')}
              className="text-[11px] sm:text-xs font-bold text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] px-2 py-2 cursor-pointer whitespace-nowrap"
            >
              {t('login')}
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className="bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-black shadow-lg shadow-indigo-600/25 transition cursor-pointer whitespace-nowrap"
            >
              {t('signup')}
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label={t('menu')}
              aria-expanded={mobileOpen}
              className="lg:hidden bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-2 rounded-xl cursor-pointer shrink-0"
            >
              {mobileOpen ? (
                <X className="w-4 h-4" aria-hidden />
              ) : (
                <Menu className="w-4 h-4" aria-hidden />
              )}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav className="lg:hidden bg-[rgb(var(--panel))] border-b border-[rgb(var(--line)/0.12)] px-4 sm:px-6 py-4 space-y-1">
            {[
              ['#features', 'nav_features'],
              ['#platform', 'nav_platform'],
              ['#pricing', 'nav_pricing'],
              ['#faq', 'nav_faq'],
            ].map(([h, k]) => (
              <a
                key={h}
                href={h}
                onClick={() => setMobileOpen(false)}
                className="block text-sm font-bold text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] py-2"
              >
                {t(k as TranslationKey)}
              </a>
            ))}
          </nav>
        )}
      </header>

      {/* HERO */}
      <section
        id="main"
        className="relative pt-10 sm:pt-20 pb-16 sm:pb-24 px-4 overflow-hidden"
      >
        <div className="absolute top-0 start-1/2 -translate-x-1/2 rtl:translate-x-1/2 w-[520px] max-w-full h-[380px] bg-indigo-600/15 blur-[130px] rounded-full pointer-events-none" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgb(var(--line)/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(var(--line)/0.04)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)] pointer-events-none" />

        <div className="max-w-5xl mx-auto text-center relative z-10 min-w-0">
          <Reveal>
            <h1 className="text-2xl sm:text-5xl lg:text-7xl font-black tracking-tight leading-[1.24] sm:leading-[1.18] break-words">
              <span className="block">{t('hero_title_1')}</span>
              <span className="bg-gradient-to-r from-indigo-500 via-violet-400 to-pink-500 bg-clip-text text-transparent block mt-1.5">
                {t('hero_title_2')}
              </span>
            </h1>
          </Reveal>

          <Reveal delay={80}>
            <p className="mt-4 sm:mt-6 text-[rgb(var(--muted))] text-xs sm:text-base lg:text-lg max-w-3xl mx-auto font-medium leading-[1.78] break-words">
              {t('hero_desc')}
            </p>
          </Reveal>

          <Reveal delay={160}>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-6 sm:pt-8">
              <button
                type="button"
                onClick={() => setMode('signup')}
                className="w-full sm:w-auto bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 active:scale-95 text-white px-6 sm:px-8 py-3.5 sm:py-4 rounded-2xl font-black text-sm shadow-xl shadow-indigo-600/30 transition flex items-center justify-center gap-2 cursor-pointer leading-[1.3]"
              >
                <span>{t('hero_cta')}</span>
                <ArrowRight
                  className="w-4 h-4 rtl:rotate-180 shrink-0"
                  aria-hidden
                />
              </button>
              <a
                href="#features"
                className="w-full sm:w-auto bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-[rgb(var(--line)/0.3)] active:scale-95 px-6 sm:px-8 py-3.5 sm:py-4 rounded-2xl font-bold text-sm transition flex items-center justify-center gap-2 leading-[1.3]"
              >
                <Compass className="w-4 h-4 shrink-0" aria-hidden />
                <span>{t('hero_demo')}</span>
              </a>
            </div>
          </Reveal>

          <Reveal delay={240}>
            <div className="relative mx-auto mt-10 sm:mt-16 max-w-4xl">
              <div className="absolute -inset-6 bg-gradient-to-r from-indigo-500/20 via-violet-500/20 to-amber-400/10 blur-3xl rounded-[2.5rem] pointer-events-none" />
              <div className="relative rounded-2xl border border-[rgb(var(--line)/0.12)] bg-[rgb(var(--panel))] shadow-2xl overflow-hidden">
                <div className="flex items-center gap-1.5 px-3 sm:px-4 h-10 border-b border-[rgb(var(--line)/0.08)]">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500/70 shrink-0" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400/70 shrink-0" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/70 shrink-0" />
                  <div className="mx-auto flex items-center gap-1.5 text-[10px] text-[rgb(var(--muted))] border border-[rgb(var(--line)/0.08)] rounded-md px-2.5 py-1 truncate max-w-[65%]">
                    <ShieldCheck
                      className="w-3 h-3 text-emerald-500 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate">www.aior.vercel.app</span>
                  </div>
                </div>

                <div className="grid grid-cols-12 min-h-[240px] sm:min-h-[280px]">
                  <aside className="hidden sm:flex col-span-3 lg:col-span-2 flex-col gap-1 border-e border-[rgb(var(--line)/0.08)] p-3">
                    <div className="flex items-center gap-2 mb-3 px-1">
                      <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shrink-0">
                        <LayoutDashboard
                          className="w-3.5 h-3.5 text-white"
                          aria-hidden
                        />
                      </div>
                      <span className="text-[10px] font-black truncate">
                        {t('mock_dashboard')}
                      </span>
                    </div>
                    {[
                      { label: 'POS', Icon: ShoppingBag },
                      { label: 'Inventory', Icon: Warehouse },
                      { label: 'Finance', Icon: TrendingUp },
                      { label: 'Staff', Icon: UserCheck },
                      { label: 'Suppliers', Icon: Receipt },
                      { label: 'Loyalty', Icon: Menu },
                    ].map(({ label, Icon }, i) => (
                      <div
                        key={label}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-[10px] font-semibold truncate ${
                          i === 0
                            ? 'bg-indigo-500/15 text-indigo-500'
                            : 'text-[rgb(var(--muted))]'
                        }`}
                      >
                        <Icon className="w-3 h-3 shrink-0" aria-hidden />
                        <span className="truncate">{label}</span>
                      </div>
                    ))}
                  </aside>

                  <main className="col-span-12 sm:col-span-9 lg:col-span-10 p-3 sm:p-4 space-y-3 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-start min-w-0">
                        <div className="text-[11px] font-black truncate">
                          {t('mock_today')}
                        </div>
                        <div className="text-[9px] text-[rgb(var(--muted))] truncate">
                          {t('mock_updated')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 text-[9px] font-bold text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-2.5 py-1 shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        <span>{t('mock_live')}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { l: 'mock_revenue', v: '$4,820', d: '+12%' },
                        { l: 'mock_orders', v: '312', d: '+8%' },
                        { l: 'mock_foodcost', v: '28%', d: '-4%' },
                      ].map((s) => (
                        <div
                          key={s.l}
                          className="rounded-xl border border-[rgb(var(--line)/0.08)] p-2 sm:p-2.5 text-start min-w-0"
                        >
                          <div className="text-[8px] sm:text-[9px] text-[rgb(var(--muted))] font-bold uppercase truncate">
                            {t(s.l as TranslationKey)}
                          </div>
                          <div className="text-xs sm:text-sm font-black mt-0.5 tabular-nums truncate">
                            {s.v}
                          </div>
                          <div className="text-[8px] sm:text-[9px] font-bold text-emerald-500 tabular-nums">
                            {s.d}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-xl border border-[rgb(var(--line)/0.08)] p-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[9px] font-bold text-[rgb(var(--muted))] uppercase tracking-wider">
                          {t('mock_revenue')}
                        </span>
                        <BarChart3
                          className="w-3.5 h-3.5 text-indigo-500"
                          aria-hidden
                        />
                      </div>
                      <div className="flex items-end gap-1 sm:gap-1.5 h-16">
                        {[40, 65, 50, 80, 60, 95, 72, 88, 55, 70, 92, 78].map(
                          (h, i) => (
                            <div
                              key={i}
                              className="flex-1 rounded-t bg-gradient-to-t from-indigo-600/40 to-violet-500/80"
                              style={{ height: `${h}%` }}
                            />
                          )
                        )}
                      </div>
                    </div>
                  </main>
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal delay={300}>
            <RestaurantsMarquee
              restaurants={restaurantsTicker}
              loading={loadingRestaurants}
              label={t('trust_label')}
              emptyText={t('trust_empty')}
            />
          </Reveal>
        </div>
      </section>

      {/* STATS */}
      <section className="border-y border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel)/0.5)]">
        <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10 grid grid-cols-2 md:grid-cols-4 gap-5 sm:gap-8">
          {stats.map((s, i) => (
            <Reveal key={s.label} delay={i * 70}>
              <Counter
                to={s.to}
                suffix={s.suffix}
                decimals={s.decimals}
                label={t(s.label)}
              />
            </Reveal>
          ))}
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <Reveal className="text-center max-w-3xl mx-auto mb-12 sm:mb-14">
            <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-[1.25] break-words">
              {t('feat_title')}
            </h2>
          </Reveal>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {features.map((f, i) => (
              <Reveal key={f.t} delay={i * 60}>
                <div className="group relative h-full bg-[rgb(var(--panel))] p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/40 transition-all duration-300 hover:-translate-y-1">
                  <div
                    className={`w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center mb-4 sm:mb-5 ring-1 ${
                      colorMap[f.c]
                    } group-hover:scale-110 transition-transform`}
                  >
                    <f.icon className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden />
                  </div>
                  <h3 className="text-base sm:text-lg font-bold mb-2 pe-5 leading-[1.4] break-words">
                    {t(f.t)}
                  </h3>
                  <p className="text-[rgb(var(--muted))] text-xs sm:text-[13px] leading-[1.65] break-words">
                    {t(f.d)}
                  </p>
                  <ChevronRight
                    className="hidden sm:block absolute top-6 end-6 w-4 h-4 opacity-0 group-hover:opacity-100 rtl:rotate-180 transition-opacity"
                    aria-hidden
                  />
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* PLATFORM (3 APPS IN ONE SYSTEM) */}
      <section
        id="platform"
        className="py-16 sm:py-24 px-4 bg-[rgb(var(--panel)/0.4)] border-y border-[rgb(var(--line)/0.08)]"
      >
        <div className="max-w-7xl mx-auto">
          <Reveal className="text-center max-w-2xl mx-auto mb-12 sm:mb-14">
            <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-[1.25] break-words">
              {t('plat_title')}
            </h2>
            <p className="text-[rgb(var(--muted))] text-xs sm:text-base mt-3 sm:mt-4 leading-[1.7] break-words">
              {t('plat_subtitle')}
            </p>
          </Reveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
            {[
              {
                Icon: Store,
                title: 'plat_resto_title',
                items: ['plat_resto_1', 'plat_resto_2', 'plat_resto_3'],
                grad: 'from-violet-600 to-indigo-500',
              },
              {
                Icon: Users,
                title: 'plat_team_title',
                items: ['plat_team_1', 'plat_team_2', 'plat_team_3'],
                grad: 'from-indigo-600 to-sky-500',
              },
              {
                Icon: CalendarCheck,
                title: 'plat_guest_title',
                items: ['plat_guest_1', 'plat_guest_2', 'plat_guest_3'],
                grad: 'from-amber-500 to-pink-500',
              },
            ].map((card, i) => (
              <Reveal key={card.title} delay={i * 90}>
                <div className="h-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/35 rounded-2xl sm:rounded-3xl p-5 sm:p-7 transition-colors">
                  <div
                    className={`w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr ${card.grad} flex items-center justify-center mb-4 sm:mb-5 shadow-lg shadow-indigo-600/15`}
                  >
                    <card.Icon
                      className="w-5 h-5 sm:w-6 sm:h-6 text-white"
                      aria-hidden
                    />
                  </div>
                  <h3 className="text-lg sm:text-xl font-black mb-4 sm:mb-5 leading-[1.35] break-words">
                    {t(card.title as TranslationKey)}
                  </h3>
                  <ul className="space-y-3">
                    {card.items.map((it) => (
                      <li
                        key={it}
                        className="flex items-start gap-2.5 text-xs sm:text-sm text-[rgb(var(--muted))] leading-[1.55]"
                      >
                        <CheckCircle2
                          className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5"
                          aria-hidden
                        />
                        <span className="break-words">
                          {t(it as TranslationKey)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="py-16 sm:py-24 px-4">
        <div className="max-w-6xl mx-auto">
          <Reveal className="text-center max-w-2xl mx-auto mb-12 sm:mb-16">
            <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-[1.25] break-words">
              {t('how_title')}
            </h2>
            <p className="text-[rgb(var(--muted))] text-xs sm:text-base mt-3 sm:mt-4 leading-[1.7] break-words">
              {t('how_subtitle')}
            </p>
          </Reveal>

          <div className="relative grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="hidden md:block absolute top-8 start-[16%] end-[16%] h-px bg-gradient-to-r from-transparent via-indigo-500/40 to-transparent" />
            {[
              { i: 'how_1_title', d: 'how_1_desc', I: UserPlus },
              { i: 'how_2_title', d: 'how_2_desc', I: ChefHat },
              { i: 'how_3_title', d: 'how_3_desc', I: TrendingUp },
            ].map((s, idx) => (
              <Reveal
                key={s.i}
                delay={idx * 120}
                className="relative text-center"
              >
                <div className="relative z-10 w-14 h-14 sm:w-16 sm:h-16 mx-auto rounded-2xl bg-[rgb(var(--panel))] border border-indigo-500/30 flex items-center justify-center mb-4 sm:mb-5">
                  <s.I
                    className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-500"
                    aria-hidden
                  />
                  <span className="absolute -top-2 -end-2 w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-black flex items-center justify-center border-2 border-[rgb(var(--bg))]">
                    {idx + 1}
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-bold mb-1.5 sm:mb-2 leading-[1.4] break-words">
                  {t(s.i as TranslationKey)}
                </h3>
                <p className="text-[rgb(var(--muted))] text-xs sm:text-[13px] leading-[1.65] max-w-xs mx-auto break-words">
                  {t(s.d as TranslationKey)}
                </p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* COMPARISON */}
      <section className="py-16 sm:py-24 px-4 bg-[rgb(var(--panel)/0.3)] border-y border-[rgb(var(--line)/0.08)]">
        <div className="max-w-5xl mx-auto">
          <Reveal className="min-w-0">
            <h2 className="text-xl sm:text-3xl font-black tracking-tight mb-5 sm:mb-6 leading-[1.3] break-words text-center">
              {t('compare_title')}
            </h2>
            <div className="overflow-x-auto rounded-2xl border border-[rgb(var(--line)/0.1)] bg-[rgb(var(--panel))]">
              <table className="w-full min-w-[300px] border-collapse">
                <thead>
                  <tr className="text-[10px] sm:text-[11px] font-black uppercase tracking-wide bg-[rgb(var(--panel-2))]">
                    <th className="p-3.5 sm:p-4 text-start text-[rgb(var(--muted))] leading-[1.35]">
                      {t('compare_col_feature')}
                    </th>
                    <th className="p-3.5 sm:p-4 text-center text-indigo-500 leading-[1.35] w-24 sm:w-36">
                      {t('compare_col_us')}
                    </th>
                    <th className="p-3.5 sm:p-4 text-center text-[rgb(var(--muted))] leading-[1.35] w-24 sm:w-36">
                      {t('compare_col_them')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[1, 2, 3, 4, 5].map((r) => (
                    <tr
                      key={r}
                      className="text-xs sm:text-sm border-t border-[rgb(var(--line)/0.08)]"
                    >
                      <td className="p-3.5 sm:p-4 text-[rgb(var(--muted))] font-medium leading-[1.45] break-words">
                        {t(`compare_${r}` as TranslationKey)}
                      </td>
                      <td className="p-3.5 sm:p-4 text-center">
                        <CheckCircle2
                          className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-500 inline-block shrink-0"
                          aria-hidden
                        />
                      </td>
                      <td className="p-3.5 sm:p-4 text-center">
                        <X
                          className="w-4 h-4 sm:w-5 sm:h-5 text-rose-500/70 inline-block shrink-0"
                          aria-hidden
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Reveal>
        </div>
      </section>

      {/* PRICING */}
      <section
        id="pricing"
        className="py-16 sm:py-24 px-4 border-y border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel)/0.4)]"
      >
        <Reveal className="max-w-7xl mx-auto text-center mb-12 sm:mb-14">
          <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-[1.25] break-words">
            {t('pricing_title')}
          </h2>
          <p className="text-[rgb(var(--muted))] text-xs sm:text-sm mt-3 sm:mt-4 max-w-xl mx-auto leading-[1.7] break-words">
            {t('pricing_subtitle')}
          </p>
        </Reveal>

        <Reveal delay={100} className="max-w-md mx-auto space-y-5">
          <div className="relative bg-[rgb(var(--panel))] p-6 sm:p-8 rounded-2xl sm:rounded-3xl border-2 border-indigo-500/40 shadow-2xl overflow-hidden">
            <div className="absolute top-0 end-0 bg-indigo-500 text-white text-[10px] font-black px-3.5 py-1.5 rounded-es-2xl inline-flex items-center gap-1">
              <Tag className="w-3 h-3 shrink-0" aria-hidden />
              <span>{t('popular')}</span>
            </div>

            <h3 className="text-lg sm:text-xl font-black relative leading-[1.35] break-words pe-24">
              {t('plan_name')}
            </h3>

            <div className="my-5 sm:my-6 relative">
              <span className="text-3xl sm:text-5xl font-black text-indigo-500 leading-[1.2] tabular-nums">
                {t('price_amount')}
              </span>
              <span className="text-[rgb(var(--muted))] text-xs font-bold block mt-1.5 leading-[1.5]">
                {t('per_month')}
              </span>
            </div>

            <p className="text-xs sm:text-[13px] text-[rgb(var(--muted))] mb-6 leading-[1.65] relative break-words">
              {t('plan_desc')}
            </p>

            <ul className="space-y-3 text-xs sm:text-[13px] mb-7 border-t border-[rgb(var(--line)/0.1)] pt-5 relative">
              {[
                'feature_check',
                'plan_f2',
                'plan_f3',
                'plan_f4',
                'plan_f5',
              ].map((k) => (
                <li
                  key={k}
                  className="flex items-start gap-2.5 leading-[1.5]"
                >
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5"
                    aria-hidden
                  />
                  <span className="break-words">
                    {t(k as TranslationKey)}
                  </span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={() => setMode('signup')}
              className="relative w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 active:scale-95 text-white font-black py-3.5 sm:py-4 rounded-xl text-sm shadow-xl transition cursor-pointer leading-[1.3]"
            >
              {t('select_plan')}
            </button>
          </div>

          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <h4 className="text-sm font-black text-[rgb(var(--fg))]">
                {t('custom_service_title')}
              </h4>
              <p className="text-xs text-[rgb(var(--muted))] leading-[1.6]">
                {t('custom_service_desc')}
              </p>
              <div className="text-xs font-extrabold text-emerald-400 tabular-nums pt-0.5">
                +{ownerWhatsappDigits || ownerWhatsapp}
              </div>
            </div>

            <a
              href={ownerWhatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition shadow-lg shadow-emerald-600/20"
            >
              <MessageCircle className="w-4 h-4 shrink-0" aria-hidden />
              <span>{t('custom_service_cta')}</span>
            </a>
          </div>
        </Reveal>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-16 sm:py-24 px-4">
        <div className="max-w-3xl mx-auto">
          <Reveal className="text-center mb-10 sm:mb-12">
            <h2 className="text-2xl sm:text-4xl font-black tracking-tight leading-[1.25] break-words">
              {t('faq_title')}
            </h2>
          </Reveal>

          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((n, i) => (
              <Reveal key={n} delay={i * 60}>
                <FAQItem
                  q={t(`faq_${n}_q` as TranslationKey)}
                  a={t(`faq_${n}_a` as TranslationKey)}
                />
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel)/0.5)] px-4 pt-12 sm:pt-14 pb-24 sm:pb-10">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-8 mb-10 sm:mb-12">
            <div className="sm:col-span-2">
              <div className="flex items-center gap-3 mb-4">
                <img
                  src="/images/aior-logo.png"
                  alt="AIOR Operation System"
                  className="w-10 h-10 rounded-2xl object-contain bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-0.5 shrink-0"
                />
                <span className="font-black text-sm sm:text-base leading-[1.25]">
                  AIOR Operation System
                </span>
              </div>
              <p className="text-xs text-[rgb(var(--muted))] leading-[1.65] max-w-xs break-words">
                {t('footer_text')}
              </p>
            </div>

            {[
              ['footer_product', ['POS', 'Inventory', 'Finance', 'Loyalty']],
              ['footer_company', ['About', 'Careers', 'Blog', 'Contact']],
              ['footer_legal', ['Privacy', 'Terms', 'Security', 'SLA']],
            ].map(([title, items]) => (
              <div key={title as string}>
                <h4 className="text-xs font-black uppercase tracking-wider mb-3.5 sm:mb-4 leading-[1.4]">
                  {t(title as TranslationKey)}
                </h4>
                <ul className="space-y-2.5">
                  {(items as string[]).map((it) => (
                    <li key={it}>
                      <a
                        href="#"
                        className="text-xs text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition-colors"
                      >
                        {it}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="pt-7 border-t border-[rgb(var(--line)/0.08)] text-center sm:text-start">
            <p className="text-[11px] text-[rgb(var(--muted))] leading-[1.5]">
              © 2026 AIOR Operation System. {t('footer_rights')}
            </p>
          </div>
        </div>
      </footer>

      {/* Sticky Mobile CTA */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 z-40 p-3 bg-[rgb(var(--bg)/0.94)] backdrop-blur-xl border-t border-[rgb(var(--line)/0.1)]">
        <button
          type="button"
          onClick={() => setMode('signup')}
          className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-black py-3 rounded-xl text-sm cursor-pointer leading-[1.3] shadow-lg shadow-indigo-600/25"
        >
          {t('signup')}
        </button>
      </div>

      {/* Back to Top */}
      {showBackTop && (
        <button
          type="button"
          aria-label={t('back_to_top')}
          title={t('back_to_top')}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-20 sm:bottom-8 end-3.5 sm:end-8 z-40 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white shadow-xl shadow-indigo-600/30 flex items-center justify-center active:scale-95 transition cursor-pointer"
        >
          <ArrowUp className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden />
        </button>
      )}

      <CookieBanner t={t} mounted={mounted} />
      <AuthModal
        mode={mode}
        setMode={setMode}
        lang={lang}
        setLang={setLang}
        t={t}
        onRestaurantSynced={fetchRestaurantsTicker}
      />
    </div>
  );
}