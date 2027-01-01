// phone_region.ts: identificacao automatica de DDI (pais) e DDD (estado/regiao do Brasil)
// a partir do numero E.164 do WhatsApp, fuso horario local e calendario oficial de
// feriados nacionais e estaduais das 27 UFs brasileiras + principais DDIs internacionais.

export type FestiveTheme =
  | 'ano_novo'
  | 'natal'
  | 'estadual'
  | 'junino'
  | 'carnaval'
  | 'pascoa'
  | 'celebracao';

export interface PhoneRegionInfo {
  phoneDigits: string;
  ddi: string;
  ddd: string;
  countryCode: string;
  countryName: string;
  uf: string;
  stateName: string;
  cityArea: string;
  regionLabel: string;
  macroRegion: string;
  tzOffsetHours: number;
  language: string;
}

export interface RegionalHolidaySpec {
  key: string;
  name: string;
  month: number; // 1-12
  day: number; // 1-31
  targetHourLocal: number; // 0-23 no fuso local do contato
  scope: 'national' | 'state' | 'regional';
  countryCode: string;
  uf: string; // '' quando nacional
  festiveTheme: FestiveTheme;
  emotionTone: string;
  themeHint: string;
  searchQuery: string;
}

interface BrDddMeta {
  uf: string;
  stateName: string;
  cityArea: string;
  macroRegion: string;
  tzOffsetHours: number;
}

const BR_DDD_MAP: Record<string, BrDddMeta> = {
  // Sao Paulo
  '11': { uf: 'SP', stateName: 'São Paulo', cityArea: 'Região Metropolitana de São Paulo', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '12': { uf: 'SP', stateName: 'São Paulo', cityArea: 'Vale do Paraíba e Litoral Norte', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '13': { uf: 'SP', stateName: 'São Paulo', cityArea: 'Baixada Santista', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '14': { uf: 'SP', stateName: 'São Paulo', cityArea: 'Bauru e região', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '15': { uf: 'SP', stateName: 'São Paulo', cityArea: 'Sorocaba e região', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '16': { uf: 'SP', stateName: 'São Paulo', cityArea: 'Ribeirão Preto e região', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '17': { uf: 'SP', stateName: 'São Paulo', cityArea: 'São José do Rio Preto e região', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '18': { uf: 'SP', stateName: 'São Paulo', cityArea: 'Presidente Prudente e região', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '19': { uf: 'SP', stateName: 'São Paulo', cityArea: 'Campinas e região', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  // Rio de Janeiro
  '21': { uf: 'RJ', stateName: 'Rio de Janeiro', cityArea: 'Região Metropolitana do Rio de Janeiro', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '22': { uf: 'RJ', stateName: 'Rio de Janeiro', cityArea: 'Região dos Lagos e Norte Fluminense', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '24': { uf: 'RJ', stateName: 'Rio de Janeiro', cityArea: 'Região Serrana e Sul Fluminense', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  // Espirito Santo
  '27': { uf: 'ES', stateName: 'Espírito Santo', cityArea: 'Grande Vitória', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '28': { uf: 'ES', stateName: 'Espírito Santo', cityArea: 'Sul do Espírito Santo', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  // Minas Gerais
  '31': { uf: 'MG', stateName: 'Minas Gerais', cityArea: 'Belo Horizonte e região', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '32': { uf: 'MG', stateName: 'Minas Gerais', cityArea: 'Juiz de Fora e Zona da Mata', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '33': { uf: 'MG', stateName: 'Minas Gerais', cityArea: 'Governador Valadares e Vale do Rio Doce', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '34': { uf: 'MG', stateName: 'Minas Gerais', cityArea: 'Triângulo Mineiro', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '35': { uf: 'MG', stateName: 'Minas Gerais', cityArea: 'Sul de Minas', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '37': { uf: 'MG', stateName: 'Minas Gerais', cityArea: 'Centro-Oeste de Minas', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  '38': { uf: 'MG', stateName: 'Minas Gerais', cityArea: 'Norte de Minas', macroRegion: 'Sudeste', tzOffsetHours: -3 },
  // Parana
  '41': { uf: 'PR', stateName: 'Paraná', cityArea: 'Curitiba e Litoral', macroRegion: 'Sul', tzOffsetHours: -3 },
  '42': { uf: 'PR', stateName: 'Paraná', cityArea: 'Ponta Grossa e Campos Gerais', macroRegion: 'Sul', tzOffsetHours: -3 },
  '43': { uf: 'PR', stateName: 'Paraná', cityArea: 'Londrina e Norte do Paraná', macroRegion: 'Sul', tzOffsetHours: -3 },
  '44': { uf: 'PR', stateName: 'Paraná', cityArea: 'Maringá e Noroeste do Paraná', macroRegion: 'Sul', tzOffsetHours: -3 },
  '45': { uf: 'PR', stateName: 'Paraná', cityArea: 'Foz do Iguaçu e Oeste do Paraná', macroRegion: 'Sul', tzOffsetHours: -3 },
  '46': { uf: 'PR', stateName: 'Paraná', cityArea: 'Sudoeste do Paraná', macroRegion: 'Sul', tzOffsetHours: -3 },
  // Santa Catarina
  '47': { uf: 'SC', stateName: 'Santa Catarina', cityArea: 'Joinville, Blumenau e Vale do Itajaí', macroRegion: 'Sul', tzOffsetHours: -3 },
  '48': { uf: 'SC', stateName: 'Santa Catarina', cityArea: 'Florianópolis e Sul Catarinense', macroRegion: 'Sul', tzOffsetHours: -3 },
  '49': { uf: 'SC', stateName: 'Santa Catarina', cityArea: 'Oeste Catarinense', macroRegion: 'Sul', tzOffsetHours: -3 },
  // Rio Grande do Sul
  '51': { uf: 'RS', stateName: 'Rio Grande do Sul', cityArea: 'Porto Alegre e Região Metropolitana', macroRegion: 'Sul', tzOffsetHours: -3 },
  '53': { uf: 'RS', stateName: 'Rio Grande do Sul', cityArea: 'Pelotas e Sul Gaúcho', macroRegion: 'Sul', tzOffsetHours: -3 },
  '54': { uf: 'RS', stateName: 'Rio Grande do Sul', cityArea: 'Serra Gaúcha e Caxias do Sul', macroRegion: 'Sul', tzOffsetHours: -3 },
  '55': { uf: 'RS', stateName: 'Rio Grande do Sul', cityArea: 'Santa Maria e Fronteira Oeste', macroRegion: 'Sul', tzOffsetHours: -3 },
  // Centro-Oeste e Norte (6x)
  '61': { uf: 'DF', stateName: 'Distrito Federal', cityArea: 'Brasília e entorno', macroRegion: 'Centro-Oeste', tzOffsetHours: -3 },
  '62': { uf: 'GO', stateName: 'Goiás', cityArea: 'Goiânia e região', macroRegion: 'Centro-Oeste', tzOffsetHours: -3 },
  '63': { uf: 'TO', stateName: 'Tocantins', cityArea: 'Palmas e Tocantins', macroRegion: 'Norte', tzOffsetHours: -3 },
  '64': { uf: 'GO', stateName: 'Goiás', cityArea: 'Rio Verde e Sul Goiano', macroRegion: 'Centro-Oeste', tzOffsetHours: -3 },
  '65': { uf: 'MT', stateName: 'Mato Grosso', cityArea: 'Cuiabá e região', macroRegion: 'Centro-Oeste', tzOffsetHours: -4 },
  '66': { uf: 'MT', stateName: 'Mato Grosso', cityArea: 'Rondonópolis e Norte de Mato Grosso', macroRegion: 'Centro-Oeste', tzOffsetHours: -4 },
  '67': { uf: 'MS', stateName: 'Mato Grosso do Sul', cityArea: 'Campo Grande e Mato Grosso do Sul', macroRegion: 'Centro-Oeste', tzOffsetHours: -4 },
  '68': { uf: 'AC', stateName: 'Acre', cityArea: 'Rio Branco e Acre', macroRegion: 'Norte', tzOffsetHours: -5 },
  '69': { uf: 'RO', stateName: 'Rondônia', cityArea: 'Porto Velho e Rondônia', macroRegion: 'Norte', tzOffsetHours: -4 },
  // Bahia e Sergipe
  '71': { uf: 'BA', stateName: 'Bahia', cityArea: 'Salvador e Região Metropolitana', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '73': { uf: 'BA', stateName: 'Bahia', cityArea: 'Ilhéus, Itabuna e Sul da Bahia', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '74': { uf: 'BA', stateName: 'Bahia', cityArea: 'Juazeiro e Norte da Bahia', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '75': { uf: 'BA', stateName: 'Bahia', cityArea: 'Feira de Santana e Recôncavo', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '77': { uf: 'BA', stateName: 'Bahia', cityArea: 'Vitória da Conquista e Oeste Baiano', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '79': { uf: 'SE', stateName: 'Sergipe', cityArea: 'Aracaju e Sergipe', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  // Nordeste (8x)
  '81': { uf: 'PE', stateName: 'Pernambuco', cityArea: 'Recife e Litoral Pernambucano', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '82': { uf: 'AL', stateName: 'Alagoas', cityArea: 'Maceió e Alagoas', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '83': { uf: 'PB', stateName: 'Paraíba', cityArea: 'João Pessoa e Paraíba', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '84': { uf: 'RN', stateName: 'Rio Grande do Norte', cityArea: 'Natal e Rio Grande do Norte', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '85': { uf: 'CE', stateName: 'Ceará', cityArea: 'Fortaleza e Região Metropolitana', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '86': { uf: 'PI', stateName: 'Piauí', cityArea: 'Teresina e Norte do Piauí', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '87': { uf: 'PE', stateName: 'Pernambuco', cityArea: 'Petrolina e Sertão de Pernambuco', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '88': { uf: 'CE', stateName: 'Ceará', cityArea: 'Juazeiro do Norte e Interior do Ceará', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '89': { uf: 'PI', stateName: 'Piauí', cityArea: 'Picos e Sul do Piauí', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  // Norte e Maranhao (9x)
  '91': { uf: 'PA', stateName: 'Pará', cityArea: 'Belém e Região Metropolitana', macroRegion: 'Norte', tzOffsetHours: -3 },
  '92': { uf: 'AM', stateName: 'Amazonas', cityArea: 'Manaus e Região Metropolitana', macroRegion: 'Norte', tzOffsetHours: -4 },
  '93': { uf: 'PA', stateName: 'Pará', cityArea: 'Santarém e Oeste do Pará', macroRegion: 'Norte', tzOffsetHours: -3 },
  '94': { uf: 'PA', stateName: 'Pará', cityArea: 'Marabá e Sul do Pará', macroRegion: 'Norte', tzOffsetHours: -3 },
  '95': { uf: 'RR', stateName: 'Roraima', cityArea: 'Boa Vista e Roraima', macroRegion: 'Norte', tzOffsetHours: -4 },
  '96': { uf: 'AP', stateName: 'Amapá', cityArea: 'Macapá e Amapá', macroRegion: 'Norte', tzOffsetHours: -3 },
  '97': { uf: 'AM', stateName: 'Amazonas', cityArea: 'Interior do Amazonas', macroRegion: 'Norte', tzOffsetHours: -4 },
  '98': { uf: 'MA', stateName: 'Maranhão', cityArea: 'São Luís e Norte do Maranhão', macroRegion: 'Nordeste', tzOffsetHours: -3 },
  '99': { uf: 'MA', stateName: 'Maranhão', cityArea: 'Imperatriz e Sul do Maranhão', macroRegion: 'Nordeste', tzOffsetHours: -3 },
};

interface DdiMeta {
  ddi: string;
  countryCode: string;
  countryName: string;
  tzOffsetHours: number;
  language: string;
}

// Ordenado do maior prefixo (3 digitos) para o menor (1 digito)
const DDI_TABLE: DdiMeta[] = [
  { ddi: '351', countryCode: 'PT', countryName: 'Portugal', tzOffsetHours: 0, language: 'pt-PT' },
  { ddi: '598', countryCode: 'UY', countryName: 'Uruguai', tzOffsetHours: -3, language: 'es' },
  { ddi: '595', countryCode: 'PY', countryName: 'Paraguai', tzOffsetHours: -4, language: 'es' },
  { ddi: '591', countryCode: 'BO', countryName: 'Bolívia', tzOffsetHours: -4, language: 'es' },
  { ddi: '593', countryCode: 'EC', countryName: 'Equador', tzOffsetHours: -5, language: 'es' },
  { ddi: '244', countryCode: 'AO', countryName: 'Angola', tzOffsetHours: 1, language: 'pt-AO' },
  { ddi: '258', countryCode: 'MZ', countryName: 'Moçambique', tzOffsetHours: 2, language: 'pt-MZ' },
  { ddi: '238', countryCode: 'CV', countryName: 'Cabo Verde', tzOffsetHours: -1, language: 'pt-CV' },
  { ddi: '353', countryCode: 'IE', countryName: 'Irlanda', tzOffsetHours: 0, language: 'en' },
  { ddi: '55', countryCode: 'BR', countryName: 'Brasil', tzOffsetHours: -3, language: 'pt-BR' },
  { ddi: '54', countryCode: 'AR', countryName: 'Argentina', tzOffsetHours: -3, language: 'es' },
  { ddi: '56', countryCode: 'CL', countryName: 'Chile', tzOffsetHours: -4, language: 'es' },
  { ddi: '57', countryCode: 'CO', countryName: 'Colômbia', tzOffsetHours: -5, language: 'es' },
  { ddi: '51', countryCode: 'PE', countryName: 'Peru', tzOffsetHours: -5, language: 'es' },
  { ddi: '52', countryCode: 'MX', countryName: 'México', tzOffsetHours: -6, language: 'es' },
  { ddi: '58', countryCode: 'VE', countryName: 'Venezuela', tzOffsetHours: -4, language: 'es' },
  { ddi: '34', countryCode: 'ES', countryName: 'Espanha', tzOffsetHours: 1, language: 'es' },
  { ddi: '39', countryCode: 'IT', countryName: 'Itália', tzOffsetHours: 1, language: 'it' },
  { ddi: '33', countryCode: 'FR', countryName: 'França', tzOffsetHours: 1, language: 'fr' },
  { ddi: '44', countryCode: 'GB', countryName: 'Reino Unido', tzOffsetHours: 0, language: 'en' },
  { ddi: '49', countryCode: 'DE', countryName: 'Alemanha', tzOffsetHours: 1, language: 'de' },
  { ddi: '41', countryCode: 'CH', countryName: 'Suíça', tzOffsetHours: 1, language: 'de' },
  { ddi: '81', countryCode: 'JP', countryName: 'Japão', tzOffsetHours: 9, language: 'ja' },
  { ddi: '61', countryCode: 'AU', countryName: 'Austrália', tzOffsetHours: 10, language: 'en' },
  { ddi: '1', countryCode: 'US', countryName: 'Estados Unidos / Canadá', tzOffsetHours: -5, language: 'en' },
];

export function resolvePhoneRegion(phoneRaw: unknown): PhoneRegionInfo {
  const digits = String(phoneRaw || '').replace(/\D+/g, '');
  if (!digits) {
    return {
      phoneDigits: '',
      ddi: '55',
      ddd: '',
      countryCode: 'BR',
      countryName: 'Brasil',
      uf: '',
      stateName: '',
      cityArea: '',
      regionLabel: 'Brasil',
      macroRegion: '',
      tzOffsetHours: -3,
      language: 'pt-BR',
    };
  }

  // Numero brasileiro local sem DDI (10 ou 11 digitos com DDD valido)
  if ((digits.length === 10 || digits.length === 11) && BR_DDD_MAP[digits.slice(0, 2)]) {
    const ddd = digits.slice(0, 2);
    const meta = BR_DDD_MAP[ddd];
    return {
      phoneDigits: `55${digits}`,
      ddi: '55',
      ddd,
      countryCode: 'BR',
      countryName: 'Brasil',
      uf: meta.uf,
      stateName: meta.stateName,
      cityArea: meta.cityArea,
      regionLabel: `${meta.cityArea} (${meta.uf})`,
      macroRegion: meta.macroRegion,
      tzOffsetHours: meta.tzOffsetHours,
      language: 'pt-BR',
    };
  }

  // Numero brasileiro completo com DDI 55 (12 ou 13 digitos)
  if (digits.startsWith('55') && digits.length >= 12) {
    const ddd = digits.slice(2, 4);
    const meta = BR_DDD_MAP[ddd];
    if (meta) {
      return {
        phoneDigits: digits,
        ddi: '55',
        ddd,
        countryCode: 'BR',
        countryName: 'Brasil',
        uf: meta.uf,
        stateName: meta.stateName,
        cityArea: meta.cityArea,
        regionLabel: `${meta.cityArea} (${meta.uf})`,
        macroRegion: meta.macroRegion,
        tzOffsetHours: meta.tzOffsetHours,
        language: 'pt-BR',
      };
    }
    return {
      phoneDigits: digits,
      ddi: '55',
      ddd,
      countryCode: 'BR',
      countryName: 'Brasil',
      uf: '',
      stateName: '',
      cityArea: ddd ? `DDD ${ddd}` : '',
      regionLabel: ddd ? `Brasil (DDD ${ddd})` : 'Brasil',
      macroRegion: '',
      tzOffsetHours: -3,
      language: 'pt-BR',
    };
  }

  for (const item of DDI_TABLE) {
    if (digits.startsWith(item.ddi) && digits.length >= item.ddi.length + 7) {
      const area = item.ddi === '1' ? digits.slice(1, 4) : '';
      return {
        phoneDigits: digits,
        ddi: item.ddi,
        ddd: area,
        countryCode: item.countryCode,
        countryName: item.countryName,
        uf: '',
        stateName: '',
        cityArea: area ? `Area ${area}` : '',
        regionLabel: area ? `${item.countryName} (+${item.ddi} ${area})` : `${item.countryName} (+${item.ddi})`,
        macroRegion: 'Internacional',
        tzOffsetHours: item.tzOffsetHours,
        language: item.language,
      };
    }
  }

  return {
    phoneDigits: digits,
    ddi: digits.slice(0, 2),
    ddd: '',
    countryCode: 'INTL',
    countryName: 'Internacional',
    uf: '',
    stateName: '',
    cityArea: '',
    regionLabel: `DDI +${digits.slice(0, 2)}`,
    macroRegion: 'Internacional',
    tzOffsetHours: -3,
    language: 'pt-BR',
  };
}

export function getLocalDatePartsForRegion(
  region: Pick<PhoneRegionInfo, 'tzOffsetHours'>,
  now = new Date(),
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  tzLabel: string;
  clockStr: string;
} {
  const off = Number.isFinite(region.tzOffsetHours) ? region.tzOffsetHours : -3;
  const local = new Date(now.getTime() + off * 3600 * 1000);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth() + 1;
  const day = local.getUTCDate();
  const hour = local.getUTCHours();
  const minute = local.getUTCMinutes();
  const pad = (n: number) => String(n).padStart(2, '0');
  const sign = off >= 0 ? '+' : '';
  const tzLabel = off === -3 ? 'BRT' : `UTC${sign}${off}`;
  return {
    year,
    month,
    day,
    hour,
    minute,
    tzLabel,
    clockStr: `${year}-${pad(month)}-${pad(day)} ${pad(hour)}:${pad(minute)} ${tzLabel}`,
  };
}

// Algoritmo de Meeus/Jones/Butcher para domingo de Pascoa
export function easterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

function addDaysUtc(year: number, month: number, day: number, deltaDays: number): { month: number; day: number } {
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return { month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

function nthWeekdayOfMonth(year: number, month: number, weekday: number, nth: number): number {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const offset = (weekday - firstDow + 7) % 7;
  return 1 + offset + (nth - 1) * 7;
}

function buildBrazilianNationalHolidays(year: number): RegionalHolidaySpec[] {
  const easter = easterSunday(year);
  const carnivalTue = addDaysUtc(year, easter.month, easter.day, -47);
  const goodFriday = addDaysUtc(year, easter.month, easter.day, -2);
  const corpusChristi = addDaysUtc(year, easter.month, easter.day, 60);
  const mothersDay = nthWeekdayOfMonth(year, 5, 0, 2);
  const fathersDay = nthWeekdayOfMonth(year, 8, 0, 2);

  return [
    {
      key: 'ano_novo',
      name: `Ano Novo ${year}`,
      month: 1,
      day: 1,
      targetHourLocal: 0,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'ano_novo',
      emotionTone: 'alegre, emocionante, inspirador e vibrante de celebracao da virada',
      themeHint: `Celebracao da virada para ${year}, renovacao, saude, realizacoes, prosperidade e gratidao`,
      searchQuery: `mensagem de audio festiva whatsapp feliz ano novo ${year} emocionante positiva`,
    },
    {
      key: 'carnaval',
      name: `Carnaval ${year}`,
      month: carnivalTue.month,
      day: carnivalTue.day,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'carnaval',
      emotionTone: 'descontraido, alegre, festivo e cheio de alto-astral',
      themeHint: 'Alegria, musica, descanso merecido, energia positiva e bons momentos neste Carnaval',
      searchQuery: 'mensagem de audio festiva whatsapp feliz carnaval alegria energia positiva',
    },
    {
      key: 'dia_da_mulher',
      name: 'Dia Internacional da Mulher',
      month: 3,
      day: 8,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'celebracao',
      emotionTone: 'caloroso, admirado, respeitoso e positivo',
      themeHint: 'Homenagem de respeito, admiracao, forca e reconhecimento no Dia da Mulher',
      searchQuery: 'mensagem de audio festiva whatsapp dia internacional da mulher homenagem',
    },
    {
      key: 'sexta_feira_santa',
      name: 'Sexta-feira Santa',
      month: goodFriday.month,
      day: goodFriday.day,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'pascoa',
      emotionTone: 'sereno, respeitoso, acolhedor e cheio de paz',
      themeHint: 'Paz, reflexao, uniao familiar e boas energias neste feriado de Sexta-feira Santa',
      searchQuery: 'mensagem de audio whatsapp sexta feira santa paz reflexao',
    },
    {
      key: 'pascoa',
      name: `Páscoa ${year}`,
      month: easter.month,
      day: easter.day,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'pascoa',
      emotionTone: 'sereno, acolhedor, esperancoso e afetuoso',
      themeHint: 'Renovacao, paz, uniao familiar e novos comecos nesta Pascoa',
      searchQuery: 'mensagem de audio festiva whatsapp feliz pascoa renovacao',
    },
    {
      key: 'tiradentes',
      name: 'Dia de Tiradentes',
      month: 4,
      day: 21,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'celebracao',
      emotionTone: 'positivo, leve e caloroso',
      themeHint: 'Feriado de Tiradentes com liberdade, descanso e boas energias para aproveitar o dia',
      searchQuery: 'mensagem de audio festiva whatsapp feriado tiradentes bom feriado',
    },
    {
      key: 'dia_do_trabalhador',
      name: 'Dia do Trabalhador',
      month: 5,
      day: 1,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'celebracao',
      emotionTone: 'animado, grato e motivador',
      themeHint: 'Reconhecimento pela dedicacao diaria, conquistas e merecido descanso',
      searchQuery: 'mensagem de audio festiva whatsapp dia do trabalhador 1 de maio',
    },
    {
      key: 'dia_das_maes',
      name: 'Dia das Mães',
      month: 5,
      day: mothersDay,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'celebracao',
      emotionTone: 'carinhoso, emocionado e cheio de ternura',
      themeHint: 'Amor, gratidao e bencaos especiais para as maes e familias',
      searchQuery: 'mensagem de audio festiva whatsapp feliz dia das maes emocionante',
    },
    {
      key: 'corpus_christi',
      name: 'Corpus Christi',
      month: corpusChristi.month,
      day: corpusChristi.day,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'pascoa',
      emotionTone: 'acolhedor, leve e positivo',
      themeHint: 'Paz, harmonia e um excelente feriado de Corpus Christi para descansar e celebrar a vida',
      searchQuery: 'mensagem de audio whatsapp feriado corpus christi paz',
    },
    {
      key: 'dia_dos_namorados',
      name: 'Dia dos Namorados',
      month: 6,
      day: 12,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'celebracao',
      emotionTone: 'leve, afetuoso e alegre',
      themeHint: 'Celebracao do amor, parceria, carinho e momentos especiais',
      searchQuery: 'mensagem de audio festiva whatsapp dia dos namorados carinho',
    },
    {
      key: 'dia_dos_pais',
      name: 'Dia dos Pais',
      month: 8,
      day: fathersDay,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'celebracao',
      emotionTone: 'caloroso, grato e emocionante',
      themeHint: 'Homenagem de gratidao, exemplo, cuidado e orgulho no Dia dos Pais',
      searchQuery: 'mensagem de audio festiva whatsapp feliz dia dos pais emocionante',
    },
    {
      key: 'independencia',
      name: 'Dia da Independência do Brasil',
      month: 9,
      day: 7,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'celebracao',
      emotionTone: 'positivo, esperancoso e entusiasmado',
      themeHint: 'Feriado de 7 de setembro com paz, otimismo e boas energias para aproveitar o dia',
      searchQuery: 'mensagem de audio festiva whatsapp 7 de setembro independencia do brasil',
    },
    {
      key: 'dia_das_criancas',
      name: 'Dia das Crianças e Nossa Senhora Aparecida',
      month: 10,
      day: 12,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'celebracao',
      emotionTone: 'sorridente, leve e inspirador',
      themeHint: 'Alegria, bencaos, leveza, sonhos e paz para toda a familia neste 12 de outubro',
      searchQuery: 'mensagem de audio festiva whatsapp 12 de outubro dia das criancas feriado',
    },
    {
      key: 'consciencia_negra',
      name: 'Dia da Consciência Negra',
      month: 11,
      day: 20,
      targetHourLocal: 9,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'celebracao',
      emotionTone: 'respeitoso, caloroso, positivo e inspirador',
      themeHint: 'Valorizacao da cultura afro-brasileira, respeito, igualdade e boas energias neste feriado',
      searchQuery: 'mensagem de audio whatsapp 20 de novembro dia da consciencia negra respeito',
    },
    {
      key: 'natal',
      name: `Natal ${year}`,
      month: 12,
      day: 25,
      targetHourLocal: 0,
      scope: 'national',
      countryCode: 'BR',
      uf: '',
      festiveTheme: 'natal',
      emotionTone: 'emocionado, acolhedor, luminoso e cheio de gratidao',
      themeHint: 'Paz, luz, amor em familia, gratidao e esperanca nesta noite especial de Natal',
      searchQuery: `mensagem de audio festiva whatsapp feliz natal ${year} emocionante`,
    },
  ];
}

function buildBrazilianStateHolidays(uf: string, year: number): RegionalHolidaySpec[] {
  const code = String(uf || '').toUpperCase();
  if (!code) return [];
  const easter = easterSunday(year);
  const penhaEs = addDaysUtc(year, easter.month, easter.day, 8); // 8 dias apos a Pascoa (N. Sra. da Penha - ES)

  const mk = (
    key: string,
    name: string,
    month: number,
    day: number,
    stateLabel: string,
    themeHint: string,
    festiveTheme: FestiveTheme = 'estadual',
  ): RegionalHolidaySpec => ({
    key,
    name,
    month,
    day,
    targetHourLocal: 9,
    scope: 'state',
    countryCode: 'BR',
    uf: code,
    festiveTheme,
    emotionTone: 'festivo, orgulhoso, acolhedor e caloroso com sotaque afetivo regional',
    themeHint,
    searchQuery: `mensagem de audio festiva whatsapp feriado estadual ${name} ${stateLabel}`,
  });

  switch (code) {
    case 'SP':
      return [
        mk('sp_revolucao_1932', 'Revolução Constitucionalista de 1932 (Feriado Estadual de São Paulo)', 7, 9, 'São Paulo', 'Celebracao do feriado estadual de 9 de julho em Sao Paulo, historia, coragem, orgulho paulista e um dia excelente de descanso e boas energias'),
      ];
    case 'RJ':
      return [
        mk('rj_sao_jorge', 'Dia de São Jorge (Feriado Estadual do Rio de Janeiro)', 4, 23, 'Rio de Janeiro', 'Celebracao do feriado de Sao Jorge no Rio de Janeiro, fe, protecao, coragem e alegria para todos os fluminenses e cariocas'),
      ];
    case 'MG':
      return [
        mk('mg_data_magna', 'Data Magna de Minas Gerais', 4, 21, 'Minas Gerais', 'Celebracao da Data Magna de Minas Gerais, hospitalidade mineira, liberdade, historia e muito carinho para a terra das alterosas'),
        mk('mg_assuncao', 'Dia de Nossa Senhora da Boa Viagem / Assunção em Minas Gerais', 8, 15, 'Minas Gerais', 'Celebracao tradicional mineira de 15 de agosto com fe, paz, cafe quentinho e muita alegria'),
      ];
    case 'ES':
      return [
        mk('es_nossa_senhora_penha', 'Dia de Nossa Senhora da Penha (Padroeira do Espírito Santo)', penhaEs.month, penhaEs.day, 'Espírito Santo', 'Festa da Penha no Espirito Santo, devocao, esperanca, paz e celebracao especial para os capixabas', 'pascoa'),
        mk('es_colonizacao', 'Dia da Colonização do Solo Espírito-Santense', 5, 23, 'Espírito Santo', 'Celebracao historica de 23 de maio no Espirito Santo, orgulho capixaba e otimo feriado'),
      ];
    case 'RS':
      return [
        mk('rs_farroupilha', 'Dia do Gaúcho — Revolução Farroupilha (Data Magna do RS)', 9, 20, 'Rio Grande do Sul', 'Celebracao do 20 de setembro no Rio Grande do Sul, Semana Farroupilha, tradicao gaucha, chimarrao, hospitalidade e orgulho do sul'),
      ];
    case 'PR':
      return [
        mk('pr_emancipacao', 'Emancipação Política do Paraná (Data Magna do PR)', 12, 19, 'Paraná', 'Celebracao da Emancipacao Politica do Parana em 19 de dezembro, orgulho paranaense e energia positiva'),
      ];
    case 'SC':
      return [
        mk('sc_dia_estado', 'Dia do Estado de Santa Catarina', 8, 11, 'Santa Catarina', 'Celebracao do Dia do Estado de Santa Catarina em 11 de agosto, belezas catarinenses, uniao e boas energias'),
        mk('sc_santa_catarina', 'Dia de Santa Catarina de Alexandria (Data Magna de SC)', 11, 25, 'Santa Catarina', 'Celebracao de Santa Catarina de Alexandria em 25 de novembro, alegria e gratidao aos catarinenses'),
      ];
    case 'BA':
      return [
        mk('ba_sao_joao', 'São João da Bahia', 6, 24, 'Bahia', 'Festa de Sao Joao na Bahia, forro, fogueira, comidas tipicas, alegria contagiante e energia boa', 'junino'),
        mk('ba_independencia_bahia', 'Independência da Bahia — Dois de Julho (Data Magna da BA)', 7, 2, 'Bahia', 'Celebracao do glorioso Dois de Julho na Bahia, historia, cultura vibrante e orgulho baiano'),
      ];
    case 'PE':
      return [
        mk('pe_data_magna', 'Data Magna de Pernambuco (Revolução Pernambucana)', 3, 6, 'Pernambuco', 'Celebracao da Data Magna de Pernambuco em 6 de marco, cultura rica, frevo, historia e orgulho pernambucano'),
        mk('pe_sao_joao', 'São João de Pernambuco', 6, 24, 'Pernambuco', 'Alegria do Sao Joao em Pernambuco, forro, tradicao nordestina e celebracao em familia', 'junino'),
      ];
    case 'CE':
      return [
        mk('ce_sao_jose', 'Dia de São José (Padroeiro do Ceará)', 3, 19, 'Ceará', 'Feriado estadual de Sao Jose no Ceara, bencaos, chuvas de prosperidade, fe e alegria para os cearenses'),
        mk('ce_data_magna', 'Data Magna do Ceará (Abolição no Ceará)', 3, 25, 'Ceará', 'Celebracao da Data Magna do Ceara em 25 de marco, Terra da Luz, liberdade e orgulho cearense'),
      ];
    case 'PB':
      return [
        mk('pb_sao_joao', 'São João da Paraíba', 6, 24, 'Paraíba', 'Alegria do Maior Sao Joao do Mundo na Paraiba, forro, tradicao e energia positiva', 'junino'),
        mk('pb_fundacao', 'Fundação da Paraíba (Data Magna da PB)', 8, 5, 'Paraíba', 'Celebracao do 5 de agosto na Paraiba, Fundacao do Estado e Dia de Nossa Senhora das Neves'),
      ];
    case 'RN':
      return [
        mk('rn_martires', 'Dia dos Mártires de Cunhaú e Uruaçu (Feriado Estadual do RN)', 10, 3, 'Rio Grande do Norte', 'Celebracao do feriado estadual de 3 de outubro no Rio Grande do Norte, paz, historia e carinho aos potiguares'),
      ];
    case 'AL':
      return [
        mk('al_sao_joao', 'São João de Alagoas (Feriado Estadual)', 6, 24, 'Alagoas', 'Celebracao do feriado estadual de Sao Joao em Alagoas, forro, tradicao e alegria', 'junino'),
        mk('al_sao_pedro', 'São Pedro de Alagoas (Feriado Estadual)', 6, 29, 'Alagoas', 'Celebracao do feriado estadual de Sao Pedro em Alagoas, encerrando os festejos juninos com alegria', 'junino'),
        mk('al_emancipacao', 'Emancipação Política de Alagoas (Data Magna de AL)', 9, 16, 'Alagoas', 'Celebracao da Emancipacao Politica de Alagoas em 16 de setembro, orgulho alagoano e otimo feriado'),
      ];
    case 'SE':
      return [
        mk('se_emancipacao', 'Emancipação Política de Sergipe (Data Magna de SE)', 7, 8, 'Sergipe', 'Celebracao da Emancipacao Politica de Sergipe em 8 de julho, cultura sergipana e muita alegria'),
      ];
    case 'PI':
      return [
        mk('pi_dia_piaui', 'Dia do Piauí (Data Magna do PI)', 10, 19, 'Piauí', 'Celebracao do Dia do Piaui em 19 de outubro, hospitalidade piauiense, historia e energia positiva'),
      ];
    case 'MA':
      return [
        mk('ma_adesao', 'Adesão do Maranhão à Independência do Brasil (Data Magna do MA)', 7, 28, 'Maranhão', 'Celebracao do 28 de julho no Maranhao, cultura maranhense, tradicao e muita alegria'),
      ];
    case 'PA':
      return [
        mk('pa_adesao', 'Adesão do Grão-Pará à Independência do Brasil (Data Magna do PA)', 8, 15, 'Pará', 'Celebracao do 15 de agosto no Para, orgulho paraense, cultura amazonica e boas energias'),
      ];
    case 'AM':
      return [
        mk('am_elevacao', 'Elevação do Amazonas à Categoria de Província (Data Magna do AM)', 9, 5, 'Amazonas', 'Celebracao do 5 de setembro no Amazonas, Dia da Amazonia, orgulho amazonense e energia positiva'),
        mk('am_conceicao', 'Dia de Nossa Senhora da Conceição (Feriado Estadual do AM)', 12, 8, 'Amazonas', 'Feriado estadual de 8 de dezembro no Amazonas, paz, devocao e alegria para as familias amazonenses'),
      ];
    case 'AC':
      return [
        mk('ac_evangelico', 'Dia do Evangélico (Feriado Estadual do Acre)', 1, 23, 'Acre', 'Celebracao do feriado estadual de 23 de janeiro no Acre, fe, paz e gratidao'),
        mk('ac_aniversario', 'Aniversário do Estado do Acre', 6, 15, 'Acre', 'Celebracao do Aniversario do Acre em 15 de junho, historia e orgulho acreano'),
        mk('ac_amazonia', 'Dia da Amazônia (Feriado Estadual do Acre)', 9, 5, 'Acre', 'Celebracao do Dia da Amazonia em 5 de setembro no Acre, natureza, vida e boas energias'),
        mk('ac_petropolis', 'Assinatura do Tratado de Petrópolis (Data Magna do AC)', 11, 17, 'Acre', 'Celebracao do 17 de novembro no Acre, Tratado de Petropolis e orgulho acreano'),
      ];
    case 'AP':
      return [
        mk('ap_sao_jose', 'Dia de São José (Padroeiro do Amapá)', 3, 19, 'Amapá', 'Feriado estadual de Sao Jose no Amapa, fe, alegria e prosperidade aos amapaenses'),
        mk('ap_criacao', 'Criação do Território Federal do Amapá (Data Magna do AP)', 9, 13, 'Amapá', 'Celebracao do 13 de setembro no Amapa, historia e orgulho amapaense'),
      ];
    case 'RO':
      return [
        mk('ro_criacao', 'Criação do Estado de Rondônia (Data Magna de RO)', 1, 4, 'Rondônia', 'Celebracao da Criacao de Rondonia em 4 de janeiro, energia nova e orgulho rondoniense'),
        mk('ro_evangelico', 'Dia do Evangélico (Feriado Estadual de Rondônia)', 6, 18, 'Rondônia', 'Celebracao do feriado estadual de 18 de junho em Rondonia, paz e bencaos'),
      ];
    case 'RR':
      return [
        mk('rr_criacao', 'Criação do Estado de Roraima (Data Magna de RR)', 10, 5, 'Roraima', 'Celebracao da Criacao de Roraima em 5 de outubro, belezas do extremo norte e alegria'),
      ];
    case 'TO':
      return [
        mk('to_natividade', 'Dia de Nossa Senhora da Natividade (Padroeira do Tocantins)', 9, 8, 'Tocantins', 'Celebracao do feriado estadual de 8 de setembro no Tocantins, paz e alegria'),
        mk('to_criacao', 'Criação do Estado do Tocantins (Data Magna do TO)', 10, 5, 'Tocantins', 'Celebracao da Criacao do Tocantins em 5 de outubro, orgulho tocantinense e otimo feriado'),
      ];
    case 'GO':
      return [
        mk('go_cidade_goias', 'Fundação da Cidade de Goiás (Data Histórica de GO)', 7, 26, 'Goiás', 'Celebracao historica de 26 de julho em Goias, cultura goiana, acolhimento e boas energias'),
        mk('go_goiania', 'Aniversário de Goiânia e Celebração Goiana', 10, 24, 'Goiás', 'Celebracao de 24 de outubro em Goias, alegria e prosperidade aos goianos'),
      ];
    case 'MT':
      return [
        mk('mt_consciencia', 'Dia da Consciência Negra em Mato Grosso', 11, 20, 'Mato Grosso', 'Celebracao do feriado de 20 de novembro em Mato Grosso, cultura, respeito e paz'),
      ];
    case 'MS':
      return [
        mk('ms_criacao', 'Criação do Estado de Mato Grosso do Sul (Data Magna do MS)', 10, 11, 'Mato Grosso do Sul', 'Celebracao da Criacao de Mato Grosso do Sul em 11 de outubro, Pantanal, cultura sul-mato-grossense e alegria'),
      ];
    case 'DF':
      return [
        mk('df_aniversario_brasilia', 'Aniversário de Brasília (Fundação do Distrito Federal)', 4, 21, 'Distrito Federal', 'Celebracao do Aniversario de Brasilia em 21 de abril, orgulho brasiliense e boas energias'),
        mk('df_evangelico', 'Dia do Evangélico (Feriado Distrital do DF)', 11, 30, 'Distrito Federal', 'Celebracao do feriado distrital de 30 de novembro no Distrito Federal, paz, fe e gratidao'),
      ];
    default:
      return [];
  }
}

function buildInternationalHolidays(region: PhoneRegionInfo, year: number): RegionalHolidaySpec[] {
  const cc = region.countryCode;
  const base: RegionalHolidaySpec[] = [
    {
      key: 'ano_novo',
      name: `Ano Novo ${year}`,
      month: 1,
      day: 1,
      targetHourLocal: 0,
      scope: 'national',
      countryCode: cc,
      uf: '',
      festiveTheme: 'ano_novo',
      emotionTone: 'alegre, emocionante e vibrante de celebracao da virada',
      themeHint: `Celebracao da virada para ${year} em ${region.countryName}`,
      searchQuery: `mensagem de audio festiva whatsapp feliz ano novo ${year}`,
    },
    {
      key: 'natal',
      name: `Natal ${year}`,
      month: 12,
      day: 25,
      targetHourLocal: 0,
      scope: 'national',
      countryCode: cc,
      uf: '',
      festiveTheme: 'natal',
      emotionTone: 'emocionado, acolhedor e luminoso',
      themeHint: `Paz, luz e uniao neste Natal em ${region.countryName}`,
      searchQuery: `mensagem de audio festiva whatsapp feliz natal ${year}`,
    },
  ];
  const mkIntl = (key: string, name: string, month: number, day: number, hint: string): RegionalHolidaySpec => ({
    key,
    name,
    month,
    day,
    targetHourLocal: 9,
    scope: 'regional',
    countryCode: cc,
    uf: '',
    festiveTheme: 'estadual',
    emotionTone: 'festivo, caloroso e entusiasmado',
    themeHint: hint,
    searchQuery: `mensagem de audio festiva whatsapp ${name} ${region.countryName}`,
  });

  if (cc === 'PT') {
    base.push(
      mkIntl('pt_25_abril', 'Dia da Liberdade — 25 de Abril (Portugal)', 4, 25, 'Celebracao do 25 de Abril em Portugal, liberdade e otimo feriado'),
      mkIntl('pt_dia_portugal', 'Dia de Portugal, de Camões e das Comunidades Portuguesas', 6, 10, 'Celebracao do 10 de Junho, Dia de Portugal, cultura e orgulho'),
    );
  } else if (cc === 'US') {
    const thanksgiving = nthWeekdayOfMonth(year, 11, 4, 4);
    base.push(
      mkIntl('us_independence', 'Independence Day (4 de Julho)', 7, 4, 'Celebracao do 4 de Julho com alegria e energia positiva'),
      mkIntl('us_thanksgiving', 'Thanksgiving (Dia de Ação de Graças)', 11, thanksgiving, 'Gratidao, uniao e celebracao no Dia de Acao de Gracas'),
    );
  } else if (cc === 'AR') {
    base.push(
      mkIntl('ar_revolucion_mayo', 'Revolución de Mayo (Argentina)', 5, 25, 'Celebracao do 25 de Maio na Argentina'),
      mkIntl('ar_independencia', 'Día de la Independencia (Argentina)', 7, 9, 'Celebracao do 9 de Julho na Argentina'),
    );
  } else if (cc === 'ES') {
    base.push(mkIntl('es_hispanidad', 'Fiesta Nacional de España', 10, 12, 'Celebracao do 12 de Outubro na Espanha'));
  } else if (cc === 'IT') {
    base.push(mkIntl('it_repubblica', 'Festa della Repubblica (Itália)', 6, 2, 'Celebracao do 2 de Junho na Italia'));
  } else if (cc === 'FR') {
    base.push(mkIntl('fr_bastille', 'Fête Nationale — 14 Juillet (França)', 7, 14, 'Celebracao do 14 de Julho na Franca'));
  } else if (cc === 'AO') {
    base.push(mkIntl('ao_independencia', 'Dia da Independência de Angola', 11, 11, 'Celebracao do 11 de Novembro em Angola'));
  } else if (cc === 'MZ') {
    base.push(mkIntl('mz_independencia', 'Dia da Independência de Moçambique', 6, 25, 'Celebracao do 25 de Junho em Mocambique'));
  }
  return base;
}

/**
 * Retorna todos os feriados (nacionais + estaduais/regionais) aplicaveis ao telefone/regiao
 * no ano informado. Quando ha colisao na mesma data (ex.: 21/04 Tiradentes e Data Magna MG / DF),
 * o feriado estadual/distrital tem prioridade para personalizar a comemoracao da regiao.
 */
export function listRegionalHolidaysForYear(region: PhoneRegionInfo, year: number): RegionalHolidaySpec[] {
  if (region.countryCode !== 'BR') {
    return buildInternationalHolidays(region, year).sort((a, b) => a.month - b.month || a.day - b.day);
  }
  const national = buildBrazilianNationalHolidays(year);
  const state = region.uf ? buildBrazilianStateHolidays(region.uf, year) : [];
  const stateDateSet = new Set(state.map((h) => `${h.month}-${h.day}`));
  const merged = [
    ...state,
    ...national.filter((h) => !stateDateSet.has(`${h.month}-${h.day}`)),
  ];
  merged.sort((a, b) => a.month - b.month || a.day - b.day);
  return merged;
}

/** Retorna todos os feriados estaduais de todas as 27 UFs (para testes manuais e consulta). */
export function listAllStateHolidaysForYear(year: number): RegionalHolidaySpec[] {
  const ufs = [
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
    'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
  ];
  const out: RegionalHolidaySpec[] = [];
  for (const uf of ufs) out.push(...buildBrazilianStateHolidays(uf, year));
  return out;
}

/** Verifica se ha um feriado ativo AGORA (na hora alvo local ou +1h de tolerancia) para o contato. */
export function findActiveHolidayForRegionNow(
  region: PhoneRegionInfo,
  now = new Date(),
): { holiday: RegionalHolidaySpec; year: number; clockStr: string } | null {
  const p = getLocalDatePartsForRegion(region, now);
  const list = listRegionalHolidaysForYear(region, p.year);
  const match = list.find(
    (h) => h.month === p.month && h.day === p.day && (p.hour === h.targetHourLocal || p.hour === h.targetHourLocal + 1),
  );
  if (!match) return null;
  return { holiday: match, year: p.year, clockStr: p.clockStr };
}

/** Verifica se HOJE (qualquer hora do dia local) e feriado nacional ou estadual na regiao do contato. */
export function findTodayHolidayForRegion(
  region: PhoneRegionInfo,
  now = new Date(),
): { holiday: RegionalHolidaySpec; year: number; clockStr: string } | null {
  const p = getLocalDatePartsForRegion(region, now);
  const list = listRegionalHolidaysForYear(region, p.year);
  const match = list.find((h) => h.month === p.month && h.day === p.day);
  if (!match) return null;
  return { holiday: match, year: p.year, clockStr: p.clockStr };
}
