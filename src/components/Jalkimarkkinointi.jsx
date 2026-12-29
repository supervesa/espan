// --- src/components/Jalkimarkkinointi.jsx ---
import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../utils/supabaseClient';
import { postNightfright } from '../utils/nightfright';
import { Sparkles, Mail, CheckCircle, Copy, ExternalLink, ListChecks } from 'lucide-react';

const PHRASE_REFERRAL_KEYS = new Set([
    'osallistuu_terveystarkastukseen',
    'hakeutuu_tyokykyarvioon',
    'tyokyky_haaste',
    'ohjaus_psykologille',
    'ohjaus_sosiaalipalvelut_tym'
]);

// Liikkuminen puheeksi -signaalit pysyvät vain 33 §:ssä eivätkä vaikuta linkkeihin tai sähköpostiin
const WELLBEING_MOVEMENT_KEYS = new Set([
    'liikkuminen_aktiivinen',
    'liikkuminen_toivoo_lisaa',
    'liikkuminen_vahainen'
]);

// Yleiset tai työnantajalle tarkoitetut linkit: eivät ruksautu automaattisesti, mutta valittavissa käsin
const MANUAL_ONLY_SNIPPET_KEYS = new Set([
    'palkkatuki_tyonantaja',
    'info',
    'ty_llisyyspalveluiden_lomakkeet',
    'tapahtumat',
    'ty_llisyyspalveluiden_tapahtumat',
    'ota_yhteytt__ty_llisyyspalveluihin',
    'ty_nhakijan_muistilista',
    'oikeudet_ja_velvollisuudet',
    'ty_tt_myysturvaneuvonta',
    'finnvera',
    'ely_yrityspalvelut',
    'tyosuojelu',
    'suomen_yrittajat',
    'yrittajan_talousapu'
]);

const isSignalActive = (signals, key) => {
    const val = signals?.[key];
    if (val === true || val === 'true') return true;
    if (val && typeof val === 'object' && val.isMuted === false) return true;
    return false;
};

const isTyokykyPhraseActive = (state, signals, key) => {
    if (isSignalActive(signals, key)) return true;
    const tk = state?.tyokyky;
    if (!tk || typeof tk !== 'object') return false;
    if (tk[key] === true) return true;
    if (tk.selected?.[key] === true) return true;
    if (Array.isArray(tk.toimenpiteet) && tk.toimenpiteet.includes(key)) return true;
    if (Array.isArray(tk.palveluohjaukset) && tk.palveluohjaukset.includes(key)) return true;
    return false;
};

const normalizeText = (str) => {
    if (!str) return '';
    return String(str)
        .toLowerCase()
        .replace(/ä/g, 'a')
        .replace(/ö/g, 'o')
        .replace(/å/g, 'a')
        .trim();
};

const getHostname = (url) => {
    if (!url) return 'Sisäinen tietoisku';
    try {
        return new URL(url).hostname;
    } catch (e) {
        return 'Linkki';
    }
};

const PROFIILI_TILA_LABELS = {
    asiakas_tekee: 'Asiakas laatii työnhakuprofiilin Työmarkkinatorilla',
    viranomainen_tekee: 'Työnhakuprofiili laaditaan ja julkaistaan puolesta',
    julkaistu: 'Työnhakuprofiili jo julkaistu',
    vapautus: 'Vapautus työnhakuprofiilista'
};

const Jalkimarkkinointi = ({ state }) => {
    const [isLoading, setIsLoading] = useState(false);

    // Lentoonlähtötarkastuksen datat
    const [planItems, setPlanItems] = useState([]);
    const [hardServices, setHardServices] = useState([]);
    const [referralTargets, setReferralTargets] = useState([]);
    const [tyokykyPhrases, setTyokykyPhrases] = useState([]);
    const [snippets, setSnippets] = useState([]);
    const [selectedSnippetIds, setSelectedSnippetIds] = useState([]);

    // Tekoälyn palauttama sähköposti
    const [emailSubject, setEmailSubject] = useState('Yhteenveto tapaamisesta – Työllisyyspalvelut');
    const [emailHtml, setEmailHtml] = useState('');
    const [emailText, setEmailText] = useState('');

    const [error, setError] = useState('');
    const [copySuccess, setCopySuccess] = useState('');

    // 1. PANSSAROITU DATAN LUKU (sähköpostiosoite pysyy vain selaimessa mailto-nappia varten, ei lähetetä AI:lle)
    const masterAsiakas = state?.asiakas || {};
    const userSignals = state?.signals || {};

    const customerEmail =
        masterAsiakas.sahkoposti ||
        state?.perustiedot?.sahkoposti ||
        state?.sahkoposti ||
        state?.asiakkaan_sahkoposti ||
        '';

    const thvState = state?.tyonhakuvelvollisuus || {};
    const rawLkm =
        masterAsiakas.lkm_arvo ??
        thvState?.muuttujat?.LKM ??
        thvState?.lkm_arvo;

    const hasNoObligation = Boolean(
        thvState?.avainsana?.includes('ei_velvoitetta') ||
        (rawLkm !== undefined && rawLkm !== '' && Number(rawLkm) === 0)
    );
    const lkmArvo = hasNoObligation ? 0 : (Number(rawLkm) || 0);

    // Työnhakuprofiilin tilanne
    const profiiliAvainsana = state?.tyonhakuprofiili?.avainsana || '';
    const profiiliTila = useMemo(() => {
        if (profiiliAvainsana === 'tm_profiili_asiakas_tekee') return 'asiakas_tekee';
        if (profiiliAvainsana === 'tm_profiili_viranomainen_tekee') return 'viranomainen_tekee';
        if (profiiliAvainsana === 'tm_profiili_julkaistu') return 'julkaistu';
        if (profiiliAvainsana === 'tm_profiili_vapautus') return 'vapautus';
        return '';
    }, [profiiliAvainsana]);

    // Automaattinen selkokielisyystutka (0 klikkausta)
    const isSelkokieli = useMemo(() => {
        const manualFi = (state?.['custom-kielitaso_suomi'] || state?.['custom-kielitaso'] || '').trim();
        return Boolean(
            isSignalActive(userSignals, 'osallistuu_tulkki') ||
            isSignalActive(userSignals, 'tulkin_tarve') ||
            isSignalActive(userSignals, 'HEIKKO_SUOMEN_KIELI') ||
            isSignalActive(userSignals, 'ESTE_KIELI') ||
            isSignalActive(userSignals, 'kielitaito_heikko') ||
            isSignalActive(userSignals, 'kielitaidon_puute') ||
            /^a[12]/i.test(manualFi) ||
            Object.keys(userSignals).some(
                (k) => /^language_fi_a[12]/i.test(k) && isSignalActive(userSignals, k)
            )
        );
    }, [userSignals, state]);

    const selkeatOhjeetVihje = isSignalActive(userSignals, 'tyotapa_selkeat_tavoitteet');

    // Suunnitelman teksti ja tapaamiskirjaus
    const finalPlanText = masterAsiakas.lopullinen_suunnitelma_teksti || '';
    const meetingSummary = state?.['custom-tapaamiskirjaus'] || '';

    // 2. HAETAAN LINKIT JA TYÖKYKY-TOIMENPIDEFRAASIT
    useEffect(() => {
        const fetchInitialData = async () => {
            try {
                const [snippetsRes, tkRes] = await Promise.all([
                    supabase.from('info_snippets').select('*').order('label'),
                    supabase
                        .from('phrases')
                        .select('phrase_key, short_title')
                        .in('grouping_key', ['tyokyky_toimenpide', 'tyokyky_palveluohjaus'])
                ]);
                if (snippetsRes.error) throw snippetsRes.error;
                if (snippetsRes.data) setSnippets(snippetsRes.data);
                if (!tkRes.error && tkRes.data) setTyokykyPhrases(tkRes.data);
            } catch (err) {
                console.error('Virhe linkkien haussa:', err);
            }
        };
        fetchInitialData();
    }, []);

    // Aktiiviset Työkyky-osion konkreettiset jatkotoimet (vain otsikot, ei diagnooseja tai päivämääriä)
    const activeTyokykyToimet = useMemo(() => {
        return tyokykyPhrases
            .filter((p) => isTyokykyPhraseActive(state, userSignals, p.phrase_key))
            .map((p) => p.short_title)
            .filter(Boolean);
    }, [tyokykyPhrases, state, userSignals]);

    // 3. SUUNNITELMAN KÄÄNNÖS (toimenpiteet, velvoittavat palvelut ja lähetekohteet)
    useEffect(() => {
        const fetchPlanDetails = async () => {
            const rawPlan = masterAsiakas.valitut_palvelut_id || state?.suunnitelma || [];
            const validPlanArray = Array.isArray(rawPlan)
                ? rawPlan
                : Object.keys(rawPlan).filter((k) => rawPlan[k]);

            if (validPlanArray.length === 0) {
                setPlanItems([]);
                setHardServices([]);
                setReferralTargets([]);
                return;
            }

            try {
                const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
                const uuidKeys = validPlanArray.filter((key) => uuidRegex.test(key));
                const textKeys = validPlanArray.filter((key) => !uuidRegex.test(key));

                const [phrasesRes, servicesRes] = await Promise.all([
                    textKeys.length > 0
                        ? supabase.from('phrases').select('phrase_key, short_title, metadata').in('phrase_key', textKeys)
                        : Promise.resolve({ data: [] }),
                    uuidKeys.length > 0
                        ? supabase.from('services').select('id, title, hard_service, requires_referral').in('id', uuidKeys)
                        : Promise.resolve({ data: [] })
                ]);

                const items = [];
                const hard = [];
                const referrals = [];

                if (phrasesRes.data) {
                    phrasesRes.data.forEach((p) => {
                        if (p.short_title) items.push(`Toimenpide: ${p.short_title}`);
                        if (PHRASE_REFERRAL_KEYS.has(p.phrase_key) || p.metadata?.referral_target) {
                            if (p.short_title && !referrals.includes(p.short_title)) {
                                referrals.push(p.short_title);
                            }
                        }
                    });
                }

                if (servicesRes.data) {
                    servicesRes.data.forEach((s) => {
                        if (s.title) items.push(`Palveluohjaus: ${s.title}`);
                        if (s.hard_service && s.title) hard.push(s.title);
                        if (s.requires_referral && s.title && !referrals.includes(s.title)) {
                            referrals.push(s.title);
                        }
                    });
                }

                setPlanItems(items);
                setHardServices(hard);
                setReferralTargets(referrals);
            } catch (err) {
                console.error('Virhe suunnitelman kääntämisessä:', err);
            }
        };
        fetchPlanDetails();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [JSON.stringify(masterAsiakas.valitut_palvelut_id), JSON.stringify(state?.suunnitelma)]);

    // 4. KOHDENNETTU LINKKIEN ESIVALINTA
    useEffect(() => {
        if (snippets.length === 0) return;

        const rawPlan = masterAsiakas.valitut_palvelut_id || state?.suunnitelma || [];
        const validPlanArray = Array.isArray(rawPlan)
            ? rawPlan
            : Object.keys(rawPlan).filter((k) => rawPlan[k]);

        // Aktiiviset signaalit pois lukien liikkuminen_hyvinvointi
        const activeSignalKeys = Object.keys(userSignals)
            .filter((key) => !WELLBEING_MOVEMENT_KEYS.has(key) && isSignalActive(userSignals, key))
            .map(normalizeText);

        const planContext = [
            ...validPlanArray,
            ...planItems,
            ...referralTargets,
            ...activeTyokykyToimet,
            meetingSummary
        ]
            .map(normalizeText)
            .join(' ')
            .replace(/helsinki-lisa/g, 'helsinkilisa');

        const fullContext = [...activeSignalKeys, planContext, normalizeText(finalPlanText)]
            .join(' ')
            .replace(/helsinki-lisa/g, 'helsinkilisa');

        const hasActivePlanOrTasks = Boolean(
            planItems.length > 0 ||
            lkmArvo > 0 ||
            profiiliTila === 'asiakas_tekee' ||
            activeTyokykyToimet.length > 0 ||
            finalPlanText.trim() ||
            meetingSummary.trim()
        );

        const hasDigiBarrier =
            isSignalActive(userSignals, 'puutteelliset_digitaidot') ||
            isSignalActive(userSignals, 'digitaitojen_puute') ||
            isSignalActive(userSignals, 'ei_pankkitunnuksia') ||
            state?.['custom-digitaidot'] === 'heikot';

        const hasEntrepreneurship =
            activeSignalKeys.some(
                (k) => (k.includes('yritta') || k.includes('yritys')) && !k.includes('ei_yritt')
            ) ||
            planContext.includes('yrittaj') ||
            planContext.includes('yrityksen perust');

        const hasHealthReferral =
            isSignalActive(userSignals, 'toimenpide_terveystarkastus') ||
            isSignalActive(userSignals, 'toimenpide_laakarin_lahete') ||
            isTyokykyPhraseActive(state, userSignals, 'toimenpide_terveystarkastus_osallistuminen') ||
            isTyokykyPhraseActive(state, userSignals, 'toimenpide_laakarintodistus') ||
            planContext.includes('terveystarkast') ||
            planContext.includes('tyokykyarvio');

        const hasFinancialNeed =
            activeSignalKeys.some(
                (k) => k.includes('talous') || k.includes('velka') || k.includes('ulosotto')
            ) ||
            planContext.includes('talousneuvol') ||
            planContext.includes('velkaneuvon') ||
            planContext.includes('talousvaikeu');

        const hasStudyInterest =
            isSignalActive(userSignals, 'alanvaihto_harkinnassa') ||
            planContext.includes('omaehtoinen opiskelu') ||
            planContext.includes('sivutoiminen opiskelu') ||
            planContext.includes('lyhytkestoinen opiskelu') ||
            planContext.includes('opiskelu tyottomana');

        const hasTvTraining =
            isSignalActive(userSignals, 'alanvaihto_harkinnassa') ||
            isSignalActive(userSignals, 'ei_tutkintoa') ||
            planContext.includes('tyovoimakoulutus');

        const ignoredTriggers = [
            'tyoton',
            'tyottomyys_pitkittynyt',
            'lomautettu',
            'irtisanottu',
            'alle_6kk_tyossa',
            'yrittajyys_kiinnostus',
            'tyokyky_alentunut',
            'tyokyky_selvityksessa'
        ];

        const preSelected = [];

        snippets.forEach((snippet) => {
            const key = normalizeText(snippet.snippet_key);

            // 1. Työnantajalinkit ja yleislinkit jäävät aina käsin valittaviksi
            if (MANUAL_ONLY_SNIPPET_KEYS.has(key)) return;

            // 2. Täsmäsäännöt info_snippets-riveille
            if (key === 'asiointipalvelu') {
                if (hasActivePlanOrTasks) preSelected.push(snippet.id);
                return;
            }
            if (key === 'tyonhakuprofiili' || key.includes('tyohaku_profiili') || key.includes('profiili')) {
                if (profiiliTila === 'asiakas_tekee') preSelected.push(snippet.id);
                return;
            }
            if (key === 'digituki_palvelu') {
                if (hasDigiBarrier) preSelected.push(snippet.id);
                return;
            }
            if (key === 'suomen_kielen_kurssit') {
                if (isSelkokieli) preSelected.push(snippet.id);
                return;
            }
            if (key === 'business_helsinki' || key === 'yrityssuomi') {
                if (hasEntrepreneurship) preSelected.push(snippet.id);
                return;
            }
            if (key === 'terveyspalveluiden_maksut') {
                if (hasHealthReferral) preSelected.push(snippet.id);
                return;
            }
            if (key === 'talousneuvola') {
                if (hasFinancialNeed) preSelected.push(snippet.id);
                return;
            }
            if (key === 'palkkatuki_henkilo') {
                if (planContext.includes('palkkatuki') || activeSignalKeys.some((k) => k.includes('palkkatuki'))) {
                    preSelected.push(snippet.id);
                }
                return;
            }
            if (key === 'tyokokeilu') {
                if (planContext.includes('tyokokeilu') || activeSignalKeys.some((k) => k.includes('tyokokeilu'))) {
                    preSelected.push(snippet.id);
                }
                return;
            }
            if (key === 'helsinki_lis__ty_nhakuun') {
                if (planContext.includes('helsinkilisa') || activeSignalKeys.some((k) => k.includes('helsinkilisa'))) {
                    preSelected.push(snippet.id);
                }
                return;
            }
            if (key === 'tyovoimakoulutus') {
                if (hasTvTraining) preSelected.push(snippet.id);
                return;
            }
            if (key === 'koulutus_ty_tt_m_n_') {
                if (hasStudyInterest) preSelected.push(snippet.id);
                return;
            }
            if (key === 'valmennukset') {
                if (
                    planContext.includes('valmennus') ||
                    activeSignalKeys.some((k) => k.includes('valmennus'))
                ) {
                    preSelected.push(snippet.id);
                }
                return;
            }

            // 3. Yleinen varasääntö mahdollisille uusille riveille
            if (snippet.triggers && snippet.triggers.trim()) {
                const triggersArray = snippet.triggers.split(',').map(normalizeText);
                const isMatch = triggersArray.some((trigger) => {
                    const cleanTrigger = trigger.replace('_puollettu', '').replace('_valittu', '');
                    if (ignoredTriggers.includes(cleanTrigger) || cleanTrigger.length < 3) return false;
                    if (activeSignalKeys.includes(cleanTrigger)) return true;
                    return fullContext.includes(cleanTrigger);
                });
                if (isMatch) preSelected.push(snippet.id);
            }
        });

        setSelectedSnippetIds(preSelected);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        snippets,
        JSON.stringify(state?.signals),
        JSON.stringify(masterAsiakas),
        JSON.stringify(state?.suunnitelma),
        planItems,
        referralTargets,
        activeTyokykyToimet,
        profiiliTila,
        lkmArvo,
        isSelkokieli,
        finalPlanText,
        meetingSummary
    ]);

    const toggleSnippet = (id) => {
        setSelectedSnippetIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        );
    };

    const handleGenerateFollowup = async () => {
        setIsLoading(true);
        setError('');
        setCopySuccess('');
        setEmailHtml('');
        setEmailText('');

        try {
            const selectedSnippetsData = snippets
                .filter((s) => selectedSnippetIds.includes(s.id))
                .map((s) => ({
                    id: s.id,
                    label: s.label,
                    url: s.url || '',
                    content: s.content || '',
                    ai_description: s.ai_description || ''
                }));

            const data = await postNightfright('/python/jalkimarkkinointi-email', {
                plan_items: planItems,
                hard_services: hardServices,
                referral_targets: referralTargets,
                tyokyky_toimet: activeTyokykyToimet,
                profiili_tila: profiiliTila,
                obligations_count: lkmArvo,
                no_obligation: hasNoObligation,
                selkokieli: isSelkokieli,
                selkeat_ohjeet_vihje: selkeatOhjeetVihje,
                selected_snippets: selectedSnippetsData,
                final_plan_text: finalPlanText,
                meeting_summary: meetingSummary
            });

            if (data?.subject) setEmailSubject(data.subject);
            setEmailHtml(data?.followupEmailHtml || '');
            setEmailText(data?.followupEmailText || '');
        } catch (err) {
            console.error('Jälkimarkkinoinnin generointivirhe:', err);
            setError(err.message || 'Yhteys Mac Minin rajapintaan epäonnistui.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleCopyRichText = async () => {
        if (!emailHtml) return;
        try {
            const blobHtml = new Blob([emailHtml], { type: 'text/html' });
            const blobText = new Blob([emailText], { type: 'text/plain' });
            const clipboardItem = new window.ClipboardItem({ 'text/html': blobHtml, 'text/plain': blobText });
            await navigator.clipboard.write([clipboardItem]);
            setCopySuccess('Sähköposti kopioitu muotoiluineen ja linkkeineen! Voit liittää sen suoraan Outlookiin/Gmailiin. ✅');
            setTimeout(() => setCopySuccess(''), 5000);
        } catch (err) {
            navigator.clipboard.writeText(emailText).then(() => {
                setCopySuccess('Sähköposti kopioitu raakatekstinä. ✅');
                setTimeout(() => setCopySuccess(''), 3000);
            });
        }
    };

    const handleMailto = () => {
        if (!emailText) return;
        const subject = encodeURIComponent(emailSubject || 'Yhteenveto tapaamisesta – Työllisyyspalvelut');
        const body = encodeURIComponent(emailText);
        window.location.href = `mailto:${customerEmail}?subject=${subject}&body=${body}`;
    };

    return (
        <section className="section-container">
            <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Mail color="var(--color-primary)" /> Tapaamisen yhteenveto (Sähköposti)
            </h2>
            <p style={{ color: 'var(--color-text-secondary)' }}>
                Tekoäly kokoaa asiakkaalle selkeän, nimettömän ja päivämäärättömän yhteenvedon sovituista asioista sekä seuraavista askeleista (Nightfright + Gemini).
            </p>

            <div className="smart-analysis-box" style={{ marginTop: '1.5rem', backgroundColor: '#f8fafc', borderColor: '#e2e8f0' }}>
                <div className="smart-analysis-header" style={{ color: 'var(--color-text-primary)' }}>
                    <ListChecks size={20} color="var(--color-primary)" /> Sähköpostin ainekset
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>

                    <div style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--color-border)', paddingBottom: '0.75rem' }}>
                        <strong style={{ width: '160px', flexShrink: 0 }}>Viestin linja:</strong>
                        <span style={{ fontSize: '0.9rem', color: 'var(--color-text-primary)' }}>
                            {isSelkokieli
                                ? 'Erittäin selkeä / selkokieli (automaattinen kielitaito-/tulkkihuomio) • Nimetön • Ei päättymispäiviä'
                                : 'Selkeä ja jämäkkä viranomaislinja • Nimetön • Ei päättymispäiviä'}
                        </span>
                    </div>

                    <div style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--color-border)', paddingBottom: '0.75rem' }}>
                        <strong style={{ width: '160px', flexShrink: 0 }}>Tapaamiskirjaus:</strong>
                        <div style={{ flex: 1 }}>
                            {meetingSummary.trim() ? (
                                <div style={{
                                    backgroundColor: '#ffffff',
                                    border: '1px solid var(--color-border)',
                                    borderLeft: '3px solid var(--color-primary)',
                                    borderRadius: '6px',
                                    padding: '0.65rem 0.85rem',
                                    fontSize: '0.9rem',
                                    lineHeight: '1.5',
                                    color: 'var(--color-text-primary)',
                                    whiteSpace: 'pre-wrap'
                                }}>
                                    {meetingSummary}
                                </div>
                            ) : (
                                <span style={{ color: 'var(--color-text-secondary)', fontStyle: 'italic', fontSize: '0.9rem' }}>
                                    Ei vielä laadittu Suunnitelma-osiossa (tekoäly käyttää suunnitelman tietoja).
                                </span>
                            )}
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--color-border)', paddingBottom: '0.75rem' }}>
                        <strong style={{ width: '160px', flexShrink: 0 }}>Toimenpiteet:</strong>
                        <div style={{ flex: 1 }}>
                            {planItems.length > 0 ? (
                                <ul style={{ margin: 0, paddingLeft: '1.2rem', color: 'var(--color-text-primary)' }}>
                                    {planItems.map((item, i) => <li key={i}>{item}</li>)}
                                </ul>
                            ) : (
                                <span style={{ color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>Ei valittuja toimenpiteitä suunnitelmassa.</span>
                            )}
                        </div>
                    </div>

                    {referralTargets.length > 0 && (
                        <div style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--color-border)', paddingBottom: '0.75rem' }}>
                            <strong style={{ width: '160px', flexShrink: 0 }}>Palveluilmoitukset:</strong>
                            <span style={{ flex: 1, fontSize: '0.9rem' }}>
                                {referralTargets.join(', ')} (kirjataan passiivimuodossa)
                            </span>
                        </div>
                    )}

                    {profiiliTila && (
                        <div style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--color-border)', paddingBottom: '0.75rem' }}>
                            <strong style={{ width: '160px', flexShrink: 0 }}>Työnhakuprofiili:</strong>
                            <span style={{ flex: 1, fontSize: '0.9rem' }}>
                                {PROFIILI_TILA_LABELS[profiiliTila]}
                            </span>
                        </div>
                    )}

                    {activeTyokykyToimet.length > 0 && (
                        <div style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--color-border)', paddingBottom: '0.75rem' }}>
                            <strong style={{ width: '160px', flexShrink: 0 }}>Työkyky-toimet:</strong>
                            <span style={{ flex: 1, fontSize: '0.9rem' }}>
                                {activeTyokykyToimet.join(', ')} (ilman diagnooseja ja päivämääriä)
                            </span>
                        </div>
                    )}

                    {finalPlanText && (
                        <div style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--color-border)', paddingBottom: '0.75rem' }}>
                            <strong style={{ width: '160px', flexShrink: 0 }}>Suunnitelma:</strong>
                            <span style={{ flex: 1, fontSize: '0.85rem', color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
                                ✓ Asiakirjan lopullinen teksti liitetty mukaan tekoälyn pohjadataksi (päivämäärät suodatetaan pois).
                            </span>
                        </div>
                    )}

                    <div style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--color-border)', paddingBottom: '0.75rem' }}>
                        <strong style={{ width: '160px', flexShrink: 0 }}>Velvollisuus:</strong>
                        <span>
                            {lkmArvo > 0
                                ? `${lkmArvo} työmahdollisuutta tarkastelujakson aikana`
                                : 'Ei määrättyä työnhakuvelvollisuutta'}
                            {hardServices.length > 0 ? ` • Velvoittava palvelu: ${hardServices.join(', ')}` : ''}
                        </span>
                    </div>

                    <div style={{ display: 'flex', gap: '1rem' }}>
                        <strong style={{ width: '160px', flexShrink: 0 }}>
                            Hyödylliset linkit ({selectedSnippetIds.length}):
                        </strong>
                        <div style={{ flex: 1 }}>
                            <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
                                Järjestelmä on esivalinnut asiakkaan tilanteeseen sopivat linkit. Linkit lisätään viestin loppuun klikattavina.
                            </p>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0.5rem' }}>
                                {snippets.map((snippet) => {
                                    const isSelected = selectedSnippetIds.includes(snippet.id);
                                    return (
                                        <label
                                            key={snippet.id}
                                            className="custom-checkbox-row"
                                            style={{
                                                backgroundColor: isSelected ? '#fffaf5' : '#fff',
                                                border: isSelected ? '1px solid var(--color-primary)' : '1px solid var(--color-border)'
                                            }}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() => toggleSnippet(snippet.id)}
                                            />
                                            <span style={{ display: 'flex', flexDirection: 'column' }}>
                                                <strong style={{ fontSize: '0.9rem' }}>{snippet.label}</strong>
                                                <span style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', fontWeight: 'normal' }}>
                                                    {getHostname(snippet.url)}
                                                </span>
                                            </span>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', margin: '2rem 0' }}>
                <button onClick={handleGenerateFollowup} disabled={isLoading} className="btn-ai" style={{ padding: '0.75rem 2rem', fontSize: '1.1rem' }}>
                    <Sparkles size={20} />
                    {isLoading ? 'Rakennetaan sähköpostia...' : 'Luo sähköpostiyhteenveto (AI)'}
                </button>
            </div>

            {error && (
                <div className="guidance-box a-tmt-guidance">
                    <div className="warning"><strong>Virhe:</strong> {error}</div>
                </div>
            )}

            {emailHtml && (
                <div className="ai-workspace">
                    <div className="ai-workspace-header">
                        <CheckCircle size={20} color="var(--color-success)" /> Valmis sähköposti
                    </div>
                    <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: '0.75rem' }}>
                        <strong>Otsikkoehdotus:</strong> {emailSubject}
                    </p>
                    <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>
                        Tarkista teksti. Kun painat Kopioi, kaikki lihavoinnit ja klikattavat linkit siirtyvät ehjänä sähköpostiisi.
                    </p>

                    <div className="email-rich-preview" dangerouslySetInnerHTML={{ __html: emailHtml }} />

                    <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <button onClick={handleCopyRichText} className="btn" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                            <Copy size={18} /> Kopioi sähköposti (Rich Text)
                        </button>
                        <button
                            onClick={handleMailto}
                            className="btn btn--secondary"
                            disabled={!customerEmail}
                            style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}
                        >
                            <ExternalLink size={18} /> Avaa sähköpostiohjelmassa
                        </button>
                        {copySuccess && <span className="feedback-text">{copySuccess}</span>}
                    </div>
                </div>
            )}
        </section>
    );
};

export default Jalkimarkkinointi;
