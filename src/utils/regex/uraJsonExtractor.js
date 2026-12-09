// --- src/utils/regex/uraJsonExtractor.js ---
import { HETU_PATTERN } from './core';
import { ENTITY_DEFINITIONS } from '../../data/entityDefinitions';

// Kirjainkokotietoiset anonymisointikuviot (eivät syö pienellä kirjoitettuja ammattisanoja)
const JSON_COMPANY_UPPER_PATTERN = /(^|[^A-Za-zÅÄÖåäö0-9])((?:[A-ZÅÄÖ][a-zA-ZåäöÅÄÖ0-9&-]*[\s-]+){1,4}(?:Oyj?|OYJ?|oyj?|Ab|AB|Tmi|TMI|Ky|KY|Ay|AY|ry|RY|r\.y\.|[Ss]äätiö[a-zåäö]*|[Oo]suuskunta[a-zåäö]*|[Kk]aupunki[a-zåäö]*|[Kk]aupungi[a-zåäö]+|[Kk]unta[a-zåäö]*|[Kk]unna[a-zåäö]+)(?::[a-zåäö]+)?)(?=$|[^A-Za-zÅÄÖåäö0-9])/g;

const JSON_COMPANY_LOWER_PATTERN = /(^|[^A-Za-zÅÄÖåäö0-9])([a-zåäö][a-zåäö0-9&-]{1,30})[\s-]+(oyj?|ab|tmi|ky|ay|ry|r\.y\.)(?::[a-zåäö]+)?(?=$|[^A-Za-zÅÄÖåäö0-9])/g;

const JSON_SCHOOL_PATTERN = /(^|[^A-Za-zÅÄÖåäö0-9])((?:[A-ZÅÄÖ][a-zA-ZåäöÅÄÖ0-9&-]*[\s-]+){1,4}(?:yliopisto|lukio|ammattiopisto|amk|AMK|ammattikorkeakoulu|opisto|akatemia|koulu|koulutuskeskus|instituutti|aikuisopisto|kansanopisto)[a-zåäö]*)(?=$|[^A-Za-zÅÄÖåäö0-9])/g;

const COMPANY_STOPWORDS = new Set([
    'ja', 'tai', 'sekä', 'että', 'yritys', 'yrityksessä', 'yrityksestä', 'yritykseen',
    'yhtiö', 'yhtiössä', 'firma', 'firmassa', 'kohteessa', 'paikassa', 'työnantaja',
    'toiminimi', 'toiminimellä', 'työskentelin', 'olin', 'työ'
]);

/**
 * Siivoaa maskatut placeholder-arvot ("xxx", "xxxx") ja ylimääräiset välilyönnit.
 */
const cleanValue = (val) => {
    if (!val || typeof val !== 'string') return '';
    const trimmed = val.replace(/\s+/g, ' ').trim();
    if (!trimmed || /^x+$/i.test(trimmed)) return '';
    return trimmed;
};

/**
 * Poistaa mahdolliset henkilö-, yritys- ja oppilaitostunnisteet vapaamuotoisesta kuvauksesta
 * syömättä varsinaista ammatillista sisältöä.
 */
const sanitizeFreeText = (val) => {
    const cleaned = cleanValue(val);
    if (!cleaned) return '';

    return cleaned
        .replace(HETU_PATTERN, '[HETU]')
        .replace(JSON_COMPANY_UPPER_PATTERN, '$1[ORGANISAATIO]')
        .replace(JSON_COMPANY_LOWER_PATTERN, (fullMatch, prefix, word) => {
            if (COMPANY_STOPWORDS.has(word.toLowerCase())) return fullMatch;
            return `${prefix}[ORGANISAATIO]`;
        })
        .replace(JSON_SCHOOL_PATTERN, '$1[OPPILAITOS]')
        .replace(/\s{2,}/g, ' ')
        .trim();
};

/**
 * Vikasietoinen ISO-päivämäärän purkaja.
 * Kestää URA-migraation vialliset muodot kuten "2001--08T00:00:00Z", "1992-02-31T00:00:00Z" ja "xxxx".
 */
const parseSafeDateParts = (isoStr) => {
    const cleaned = cleanValue(isoStr);
    if (!cleaned) return null;

    const match = cleaned.match(/^(\d{4})-(\d{1,2})?-(\d{1,2})?/);
    if (!match) return null;

    const year = parseInt(match[1], 10);
    const rawMonth = match[2] ? parseInt(match[2], 10) : null;
    const rawDay = match[3] ? parseInt(match[3], 10) : null;

    const month = rawMonth && rawMonth >= 1 && rawMonth <= 12 ? rawMonth : null;
    let day = null;

    if (month && rawDay && rawDay >= 1 && rawDay <= 31) {
        const maxDaysInMonth = new Date(year, month, 0).getDate();
        day = Math.min(rawDay, maxDaysInMonth);
    }

    return { year, month, day };
};

/**
 * Muotoilee päivämäärän muotoon KK/VVVV (tai VVVV) työhistoriaa varten.
 */
const formatMonthYear = (isoStr, precisionCode = 'Paiva') => {
    const parts = parseSafeDateParts(isoStr);
    if (!parts) return '';
    if (!parts.month || precisionCode === 'Vuosi') return `${parts.year}`;
    return `${String(parts.month).padStart(2, '0')}/${parts.year}`;
};

/**
 * Muotoilee päivämäärän muotoon PP.KK.VVVV palveluita varten.
 */
const formatFinnishDate = (isoStr, precisionCode = 'Paiva') => {
    const parts = parseSafeDateParts(isoStr);
    if (!parts) return '';
    if (!parts.month || precisionCode === 'Vuosi') return `${parts.year}`;
    if (!parts.day || precisionCode === 'Kuukausi') {
        return `${String(parts.month).padStart(2, '0')}/${parts.year}`;
    }
    return `${String(parts.day).padStart(2, '0')}.${String(parts.month).padStart(2, '0')}.${parts.year}`;
};

/**
 * Laskee järjestysarvon (YYYYMM) aikajärjestystä varten.
 */
const getSortKey = (isoStr) => {
    const parts = parseSafeDateParts(isoStr);
    if (!parts) return 0;
    return parts.year * 100 + (parts.month || 0);
};

/**
 * Etsii tekstistä kaikki validit top-level JSON-lohkot ([...] tai {...}).
 * Toimii adaptiivisesti, vaikka syötteessä olisi 1 tai useampi JSON peräkkäin.
 */
const extractJsonBlocks = (rawInput) => {
    if (!rawInput || typeof rawInput !== 'string') return [];

    const blocks = [];
    let depth = 0;
    let inString = false;
    let escapeNext = false;
    let startIdx = -1;

    for (let i = 0; i < rawInput.length; i++) {
        const ch = rawInput[i];

        if (escapeNext) {
            escapeNext = false;
            continue;
        }

        if (ch === '\\' && inString) {
            escapeNext = true;
            continue;
        }

        if (ch === '"') {
            inString = !inString;
            continue;
        }

        if (inString) continue;

        if (ch === '{' || ch === '[') {
            if (depth === 0) startIdx = i;
            depth++;
        } else if (ch === '}' || ch === ']') {
            if (depth > 0) {
                depth--;
                if (depth === 0 && startIdx !== -1) {
                    const candidate = rawInput.slice(startIdx, i + 1);
                    try {
                        const parsed = JSON.parse(candidate);
                        if (parsed && typeof parsed === 'object') {
                            blocks.push(parsed);
                        }
                    } catch {
                        // Ohitetaan virheelliset tai tekstin seassa olevat hakasulkeet esim. [ORGANISAATIO]
                    }
                    startIdx = -1;
                }
            }
        }
    }

    return blocks;
};

/**
 * Tarkistaa, onko yksittäinen objekti URA/TMT-palvelutietue.
 */
const isServiceRecord = (obj) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    return Boolean(obj.palvelutyyppiKoodi || obj.palvelussaoloAvain || obj.palvelunNimiTeksti);
};

/**
 * Tarkistaa, onko yksittäinen objekti URA/TMT-kokemustietue (työ tai koulutus).
 */
const isExperienceRecord = (obj) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    return Boolean(
        obj.experienceType !== undefined ||
        obj.jobTitle !== undefined ||
        obj.education !== undefined
    );
};

/**
 * Mäppää URA-palvelutyyppikoodin ENTITY_DEFINITIONS-avaimeksi.
 * Jos vastaavaa avainta ei ole sanakirjassa, palauttaa suoraan selkokielisen suomenkielisen nimen,
 * jotta vanhemmatkin listakomponentit näyttävät luettavan otsikon raa'an teknisen avaimen sijaan.
 */
const resolveServiceEntityKey = (palvelutyyppiKoodi, palvelunNimiTeksti = '') => {
    const code = String(palvelutyyppiKoodi?.code || '').trim();
    const labelFi = cleanValue(palvelutyyppiKoodi?.labels?.fi);
    const labelLower = labelFi.toLowerCase();
    const nameLower = cleanValue(palvelunNimiTeksti).toLowerCase();
    const combined = `${labelLower} ${nameLower}`;

    let candidateKey = null;

    if (code === '11' || combined.includes('kuntouttava työtoiminta')) candidateKey = 'kuntouttava_tyotoiminta';
    else if (combined.includes('työkokeilu')) candidateKey = 'tyokokeilu';
    else if (combined.includes('palkkatu')) candidateKey = 'palkkatuki';
    else if (combined.includes('työvoimakoulutus')) candidateKey = 'tyovoimakoulutus';
    else if (combined.includes('kotoutumista tukeva') || combined.includes('kotoutujan omaehtoinen')) candidateKey = 'opiskelu_kotoutuja';
    else if (combined.includes('omaehtoinen opiskelu') || combined.includes('omaehtoiset opinnot')) candidateKey = 'opiskelu_omaehtoinen';
    else if (combined.includes('lyhytkestoinen opiskelu')) candidateKey = 'opiskelu_lyhytkestoinen';
    else if (combined.includes('sivutoiminen opiskelu')) candidateKey = 'opiskelu_sivutoiminen';

    if (candidateKey && ENTITY_DEFINITIONS[candidateKey]) {
        return candidateKey;
    }

    return labelFi || 'Muu palvelu';
};

/**
 * Pääfunktio: Tunnistaa ja purkaa URA/TMT-JSON-rakenteet adaptiivisesti suoraan muistissa.
 * Mitään tietoja ei lähetetä tai tallenneta tietokantaan.
 */
export const parseUraJson = (rawInput) => {
    const emptyResult = {
        isJson: false,
        summary: {
            workCount: 0,
            eduCount: 0,
            serviceCount: 0,
            activeServiceCount: 0,
            completedServiceCount: 0
        },
        tyohistoria: '',
        suoritetut_koulutukset: [],
        aktiivisetPalvelut: [],
        activeTriggers: [],
        escoProfession: '',
        tilaTyoton: false
    };

    const blocks = extractJsonBlocks(rawInput);
    if (blocks.length === 0) return emptyResult;

    const rawExperiences = [];
    const rawServices = [];

    const collectFromNode = (node) => {
        if (!node || typeof node !== 'object') return;

        if (Array.isArray(node)) {
            node.forEach((item) => {
                if (isExperienceRecord(item)) {
                    rawExperiences.push(item);
                } else if (isServiceRecord(item)) {
                    rawServices.push({ record: item, isActiveRecord: false });
                }
            });
            return;
        }

        // Palveluobjekti: { activeRecords: [...], completedRecords: [...] }
        if (Array.isArray(node.activeRecords)) {
            node.activeRecords.forEach((rec) => {
                if (isServiceRecord(rec)) rawServices.push({ record: rec, isActiveRecord: true });
            });
        }
        if (Array.isArray(node.completedRecords)) {
            node.completedRecords.forEach((rec) => {
                if (isServiceRecord(rec)) rawServices.push({ record: rec, isActiveRecord: false });
            });
        }

        // Yksittäinen palvelu- tai kokemusobjekti
        if (isServiceRecord(node)) {
            rawServices.push({ record: node, isActiveRecord: false });
        } else if (isExperienceRecord(node)) {
            rawExperiences.push(node);
        }
    };

    blocks.forEach(collectFromNode);

    if (rawExperiences.length === 0 && rawServices.length === 0) {
        return emptyResult;
    }

    // ==========================================
    // 1. TYÖKOKEMUS (experienceType === 1)
    // ==========================================
    const workMap = new Map();

    rawExperiences
        .filter((item) => item.experienceType === 1 || (!item.education && item.jobTitle))
        .forEach((item) => {
            const rawTitle = cleanValue(item.jobTitle);
            if (!rawTitle) return;

            const start = formatMonthYear(item.startDate, item.startDatePrecision?.code);
            const end = item.ongoing ? 'nykyhetki' : formatMonthYear(item.endDate, item.endDatePrecision?.code);
            const description = sanitizeFreeText(item.jobDescription);

            let dateRange = '';
            if (start && end) {
                dateRange = start === end ? start : `${start} – ${end}`;
            } else if (start) {
                dateRange = `${start} –`;
            } else if (end) {
                dateRange = `– ${end}`;
            }

            const dedupKey = `${rawTitle.toLowerCase()}|${start}|${end}`;
            const existing = workMap.get(dedupKey);

            if (existing) {
                if (description && !existing.description) {
                    existing.description = description;
                }
            } else {
                workMap.set(dedupKey, {
                    title: rawTitle,
                    dateRange,
                    description,
                    ongoing: Boolean(item.ongoing),
                    sortKey: Math.max(getSortKey(item.endDate), getSortKey(item.startDate))
                });
            }
        });

    const workItems = Array.from(workMap.values()).sort((a, b) => b.sortKey - a.sortKey);

    const tyohistoria = workItems.length > 0
        ? workItems.map((w) => {
            const prefix = w.dateRange ? `${w.dateRange}: ` : '';
            const desc = w.description ? ` (${w.description})` : '';
            return `• ${prefix}${w.title}${desc}`;
        }).join('\n')
        : 'Ei selkeitä työpaikkamerkintöjä.';

    // ==========================================
    // 2. KOULUTUS (experienceType === 3)
    // ==========================================
    const eduMap = new Map();

    rawExperiences
        .filter((item) => item.experienceType === 3 || item.education)
        .forEach((item) => {
            const degreeLabel = cleanValue(item.education?.labels?.fi);
            const fallbackDesc = cleanValue(item.educationDescription)
                .replace(/^\d+\s*/, '')
                .replace(/\bx+\b/gi, '')
                .replace(/tod\.?\s*es\.?/gi, '')
                .replace(/\s+/g, ' ')
                .trim();

            const tutkinto = degreeLabel || fallbackDesc;
            if (!tutkinto) return;

            const startParts = parseSafeDateParts(item.startDate);
            const endParts = parseSafeDateParts(item.endDate);

            const statusLabel = cleanValue(item.educationStatus?.labels?.fi);
            const isAborted = Boolean(item.abortedOverYearAgo) || statusLabel.toLowerCase().includes('keskeyt');
            const finalTutkinto = isAborted ? `${tutkinto} (keskeytynyt)` : tutkinto;

            // Valmiille tutkinnoille valmistumisvuosi (istuu "Valmistumisvuosi:"-kenttään);
            // keskeytyneille tiivis vuosiväli ilman kahdelle riville katkeamista.
            let vuosi = '';
            if (!isAborted) {
                vuosi = endParts ? String(endParts.year) : (startParts ? String(startParts.year) : '');
            } else if (startParts && endParts) {
                vuosi = startParts.year === endParts.year
                    ? String(endParts.year)
                    : `${startParts.year}–${endParts.year}`;
            } else {
                vuosi = endParts ? String(endParts.year) : (startParts ? String(startParts.year) : '');
            }

            const dedupKey = `${finalTutkinto.toLowerCase()}|${vuosi}`;
            if (!eduMap.has(dedupKey)) {
                eduMap.set(dedupKey, {
                    tutkinto: finalTutkinto,
                    vuosi,
                    valmis: !isAborted,
                    sortKey: Math.max(getSortKey(item.endDate), getSortKey(item.startDate))
                });
            }
        });

    const suoritetut_koulutukset = Array.from(eduMap.values())
        .sort((a, b) => b.sortKey - a.sortKey)
        .map(({ tutkinto, vuosi, valmis }) => ({ tutkinto, vuosi, valmis }));

    // ==========================================
    // 3. PALVELUT (activeRecords & completedRecords)
    // ==========================================
    const serviceMap = new Map();
    let activeServiceCount = 0;
    let completedServiceCount = 0;

    rawServices.forEach(({ record, isActiveRecord }) => {
        const typeLabel = cleanValue(record.palvelutyyppiKoodi?.labels?.fi);
        const serviceName = cleanValue(record.palvelunNimiTeksti);
        const orgName = cleanValue(record.muokkaajatieto?.official?.organization?.labels?.fi);
        const tilaLabel = cleanValue(record.tilaKoodi?.labels?.fi);

        const entityKey = resolveServiceEntityKey(record.palvelutyyppiKoodi, serviceName);
        const alku = formatFinnishDate(record.alkuPvm);
        const loppu = formatFinnishDate(record.loppuPvm);

        const tarkenne = serviceName || orgName || '';

        const uniqueId = cleanValue(record.palvelussaolonYksiloivaTunnus);
        const dedupKey = uniqueId || `${entityKey}|${alku}|${loppu}|${tarkenne.toLowerCase()}`;

        if (!serviceMap.has(dedupKey)) {
            if (isActiveRecord) activeServiceCount++;
            else completedServiceCount++;

            serviceMap.set(dedupKey, {
                id: window.crypto.randomUUID(),
                entity_key: entityKey,
                category: entityKey.startsWith('opiskelu') ? 'opiskelu' : 'palvelu',
                data: {
                    alku,
                    loppu,
                    tarkenne,
                    nimi: tarkenne,
                    jarjestaja: orgName || tarkenne,
                    palvelutyyppi: typeLabel || entityKey
                },
                meta: {
                    source: 'ura_json',
                    tila: tilaLabel || (isActiveRecord ? 'Aktiivinen' : 'Päättynyt'),
                    isActiveRecord,
                    timestamp: new Date().toISOString()
                }
            });
        }
    });

    const aktiivisetPalvelut = Array.from(serviceMap.values());

    // ==========================================
    // 4. AUTOMAATTISET HUOMIOT
    // ==========================================
    const activeTriggers = [];
    if (workItems.some((w) => w.title.toLowerCase().includes('yrittäj'))) {
        activeTriggers.push('Yrittäjätausta');
    }
    if (activeServiceCount > 0) {
        activeTriggers.push('Aktiivinen palvelujakso');
    }

    return {
        isJson: true,
        summary: {
            workCount: workItems.length,
            eduCount: suoritetut_koulutukset.length,
            serviceCount: aktiivisetPalvelut.length,
            activeServiceCount,
            completedServiceCount
        },
        tyohistoria,
        suoritetut_koulutukset,
        aktiivisetPalvelut,
        activeTriggers,
        escoProfession: '',
        tilaTyoton: false
    };
};