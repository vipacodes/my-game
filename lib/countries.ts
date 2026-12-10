/**
 * Real-country validation for profile country/region.
 * Accepts canonical names (case-insensitive), ISO alpha-2/alpha-3 codes,
 * and common aliases. Anything else (codes like "jk", phone numbers,
 * emails, gibberish) is rejected. Canonical full name is stored.
 */

const RAW = `Afghanistan:AF:AFG,Albania:AL:ALB,Algeria:DZ:DZA,American Samoa:AS:ASM,Andorra:AD:AND,Angola:AO:AGO,Anguilla:AI:AIA,Antarctica:AQ:ATA,Antigua and Barbuda:AG:ATG,Argentina:AR:ARG,Armenia:AM:ARM,Aruba:AW:ABW,Australia:AU:AUS,Austria:AT:AUT,Azerbaijan:AZ:AZE,Bahamas:BS:BHS,Bahrain:BH:BHR,Bangladesh:BD:BGD,Barbados:BB:BRB,Belarus:BY:BLR,Belgium:BE:BEL,Belize:BZ:BLZ,Benin:BJ:BEN,Bermuda:BM:BMU,Bhutan:BT:BTN,Bolivia:BO:BOL,Bosnia and Herzegovina:BA:BIH,Botswana:BW:BWA,Brazil:BR:BRA,British Virgin Islands:VG:VGB,Brunei:BN:BRN,Bulgaria:BG:BGR,Burkina Faso:BF:BFA,Burundi:BI:BDI,Cambodia:KH:KHM,Cameroon:CM:CMR,Canada:CA:CAN,Cape Verde:CV:CPV,Cayman Islands:KY:CYM,Central African Republic:CF:CAF,Chad:TD:TCD,Chile:CL:CHL,China:CN:CHN,Colombia:CO:COL,Comoros:KM:COM,Congo:CG:COG,DR Congo:CD:COD,Cook Islands:CK:COK,Costa Rica:CR:CRI,Croatia:HR:HRV,Cuba:CU:CUB,Cyprus:CY:CYP,Czechia:CZ:CZE,Denmark:DK:DNK,Djibouti:DJ:DJI,Dominica:DM:DMA,Dominican Republic:DO:DOM,Ecuador:EC:ECU,Egypt:EG:EGY,El Salvador:SV:SLV,Equatorial Guinea:GQ:GNQ,Eritrea:ER:ERI,Estonia:EE:EST,Eswatini:SZ:SWZ,Ethiopia:ET:ETH,Falkland Islands:FK:FLK,Faroe Islands:FO:FRO,Fiji:FJ:FJI,Finland:FI:FIN,France:FR:FRA,French Guiana:GF:GUF,French Polynesia:PF:PYF,Gabon:GA:GAB,Gambia:GM:GMB,Georgia:GE:GEO,Germany:DE:DEU,Ghana:GH:GHA,Gibraltar:GI:GIB,Greece:GR:GRC,Greenland:GL:GRL,Grenada:GD:GRD,Guadeloupe:GP:GLP,Guam:GU:GUM,Guatemala:GT:GTM,Guernsey:GG:GGY,Guinea:GN:GIN,Guinea-Bissau:GW:GNB,Guyana:GY:GUY,Haiti:HT:HTI,Honduras:HN:HND,Hong Kong:HK:HKG,Hungary:HU:HUN,Iceland:IS:ISL,India:IN:IND,Indonesia:ID:IDN,Iran:IR:IRN,Iraq:IQ:IRQ,Ireland:IE:IRL,Isle of Man:IM:IMN,Israel:IL:ISR,Italy:IT:ITA,Ivory Coast:CI:CIV,Jamaica:JM:JAM,Japan:JP:JPN,Jersey:JE:JEY,Jordan:JO:JOR,Kazakhstan:KZ:KAZ,Kenya:KE:KEN,Kiribati:KI:KIR,Kosovo:XK:XKX,Kuwait:KW:KWT,Kyrgyzstan:KG:KGZ,Laos:LA:LAO,Latvia:LV:LVA,Lebanon:LB:LBN,Lesotho:LS:LSO,Liberia:LR:LBR,Libya:LY:LBY,Liechtenstein:LI:LIE,Lithuania:LT:LTU,Luxembourg:LU:LUX,Madagascar:MG:MDG,Malawi:MW:MWI,Malaysia:MY:MYS,Maldives:MV:MDV,Mali:ML:MLI,Malta:MT:MLT,Marshall Islands:MH:MHL,Martinique:MQ:MTQ,Mauritania:MR:MRT,Mauritius:MU:MUS,Mayotte:YT:MYT,Mexico:MX:MEX,Micronesia:FM:FSM,Moldova:MD:MDA,Monaco:MC:MCO,Mongolia:MN:MNG,Montenegro:ME:MNE,Montserrat:MS:MSR,Morocco:MA:MAR,Mozambique:MZ:MOZ,Myanmar:MM:MMR,Namibia:NA:NAM,Nauru:NR:NRU,Nepal:NP:NPL,Netherlands:NL:NLD,New Caledonia:NC:NCL,New Zealand:NZ:NZL,Nicaragua:NI:NIC,Niger:NE:NER,Nigeria:NG:NGA,Niue:NU:NIU,Norfolk Island:NF:NFK,North Korea:KP:PRK,North Macedonia:MK:MKD,Northern Mariana Islands:MP:MNP,Norway:NO:NOR,Oman:OM:OMN,Pakistan:PK:PAK,Palau:PW:PLW,Palestine:PS:PSE,Panama:PA:PAN,Papua New Guinea:PG:PNG,Paraguay:PY:PRY,Peru:PE:PER,Philippines:PH:PHL,Pitcairn Islands:PN:PCN,Poland:PL:POL,Portugal:PT:PRT,Puerto Rico:PR:PRI,Qatar:QA:QAT,Reunion:RE:REU,Romania:RO:ROU,Russia:RU:RUS,Rwanda:RW:RWA,Saint Barthelemy:BL:BLM,Saint Helena:SH:SHN,Saint Kitts and Nevis:KN:KNA,Saint Lucia:LC:LCA,Saint Martin:MF:MAF,Saint Pierre and Miquelon:PM:SPM,Saint Vincent and the Grenadines:VC:VCT,Samoa:WS:WSM,San Marino:SM:SMR,Sao Tome and Principe:ST:STP,Saudi Arabia:SA:SAU,Senegal:SN:SEN,Serbia:RS:SRB,Seychelles:SC:SYC,Sierra Leone:SL:SLE,Singapore:SG:SGP,Sint Maarten:SX:SXM,Slovakia:SK:SVK,Slovenia:SI:SVN,Solomon Islands:SB:SLB,Somalia:SO:SOM,South Africa:ZA:ZAF,South Korea:KR:KOR,South Sudan:SS:SSD,Spain:ES:ESP,Sri Lanka:LK:LKA,Sudan:SD:SDN,Suriname:SR:SUR,Sweden:SE:SWE,Switzerland:CH:CHE,Syria:SY:SYR,Taiwan:TW:TWN,Tajikistan:TJ:TJK,Tanzania:TZ:TZA,Thailand:TH:THA,Timor-Leste:TL:TLS,Togo:TG:TGO,Tokelau:TK:TKL,Tonga:TO:TON,Trinidad and Tobago:TT:TTO,Tunisia:TN:TUN,Turkey:TR:TUR,Turkmenistan:TM:TKM,Turks and Caicos Islands:TC:TCA,Tuvalu:TV:TUV,Uganda:UG:UGA,Ukraine:UA:UKR,United Arab Emirates:AE:ARE,United Kingdom:GB:GBR,United States:US:USA,Uruguay:UY:URY,Uzbekistan:UZ:UZB,Vanuatu:VU:VUT,Vatican City:VA:VAT,Venezuela:VE:VEN,Vietnam:VN:VNM,Virgin Islands (US):VI:VIR,Wallis and Futuna:WF:WLF,Western Sahara:EH:ESH,Yemen:YE:YEM,Zambia:ZM:ZMB,Zimbabwe:ZW:ZWE`;

export interface Country {
  name: string;
  code2: string;
  code3: string;
}

export const COUNTRIES: Country[] = RAW.split(",")
  .map((part) => {
    const [name, code2, code3] = part.split(":");
    return { name: name.trim(), code2: (code2 ?? "").trim(), code3: (code3 ?? "").trim() };
  })
  .filter((c) => c.name && c.code2 && c.code3);

const ALIASES: Record<string, string> = {
  usa: "United States",
  "u.s.a.": "United States",
  us: "United States",
  america: "United States",
  uk: "United Kingdom",
  "u.k.": "United Kingdom",
  britain: "United Kingdom",
  england: "United Kingdom",
  scotland: "United Kingdom",
  wales: "United Kingdom",
  uae: "United Arab Emirates",
  emirates: "United Arab Emirates",
  holland: "Netherlands",
  ivorycoast: "Ivory Coast",
  "côte d'ivoire": "Ivory Coast",
  "democratic republic of the congo": "DR Congo",
  "congo drc": "DR Congo",
  drc: "DR Congo",
  "czech republic": "Czechia",
  "north macedonia": "North Macedonia",
  macedonia: "North Macedonia",
  "south korea": "South Korea",
  korea: "South Korea",
  "north korea": "North Korea",
};

/** Returns the canonical country name, or null if input is not a real country. */
export function normalizeCountry(input: string | null | undefined): string | null {
  const raw = String(input ?? "").trim();
  if (!raw) return "";
  // Reject obvious non-country input fast (emails, phone numbers, urls).
  if (/[@+()\d]/.test(raw) || raw.includes("http")) return null;
  const lower = raw.toLowerCase().replace(/\s+/g, " ");
  if (ALIASES[lower]) return ALIASES[lower];
  const upper = raw.toUpperCase().replace(/\./g, "");
  if (upper.length === 2) {
    const hit = COUNTRIES.find((c) => c.code2 === upper);
    return hit ? hit.name : null;
  }
  if (upper.length === 3) {
    const hit = COUNTRIES.find((c) => c.code3 === upper);
    return hit ? hit.name : null;
  }
  const byName = COUNTRIES.find((c) => c.name.toLowerCase() === lower);
  return byName ? byName.name : null;
}

export function isValidCountry(input: string | null | undefined): boolean {
  return normalizeCountry(input) !== null;
}

/** Lookup by canonical name, alpha-2 or alpha-3 (case-insensitive). */
export function findCountry(input: string | null | undefined): Country | null {
  const raw = String(input ?? "").trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const upper = raw.toUpperCase();
  return (
    COUNTRIES.find((c) => c.name.toLowerCase() === lower) ??
    COUNTRIES.find((c) => c.code2 === upper) ??
    COUNTRIES.find((c) => c.code3 === upper) ??
    null
  );
}

/**
 * Flag image for a stored country value. Flags render as PNG images because
 * Windows browsers do not draw regional-indicator emoji as flags.
 */
export function countryFlagUrl(input: string | null | undefined): string | null {
  const c = findCountry(input);
  return c ? `https://flagcdn.com/w80/${c.code2.toLowerCase()}.png` : null;
}
