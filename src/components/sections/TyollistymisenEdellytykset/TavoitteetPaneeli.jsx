// --- src/components/sections/TyollistymisenEdellytykset/TavoitteetPaneeli.jsx ---

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { GraduationCap, Compass, Sparkles, Users, Sun } from 'lucide-react';
import Tag from '../../common/Tag';
import OptionGroup from '../../common/OptionGroup';
import Checkbox from '../../common/Checkbox';
import Badge from '../../common/Badge';
import { useSmartText } from './useSmartText';
import TavoiteAmmattiValitsin from './TavoiteAmmattiValitsin';

const isSignalActive = (signals, key) => {
    const val = signals?.[key];
    if (val === true) return true;
    if (val && typeof val === 'object' && val.isMuted === false) return true;
    return false;
};

const SUUNTA_OPTIONS = [
    { id: 'avoimet_markkinat', label: 'Työllistyminen avoimille markkinoille' },
    { id: 'koulutus_alanvaihto', label: 'Koulutus / alanvaihto' },
    { id: 'yrittajyys', label: 'Yrittäjyys' },
    { id: 'tilanteen_selvittely', label: 'Työkyvyn / tilanteen selvittely' }
];

const extractLatestYear = (text) => {
    if (!text) return null;
    const matches = String(text).match(/\b(19\d{2}|20\d{2})\b/g);
    if (!matches || matches.length === 0) return null;
    return Math.max(...matches.map((y) => parseInt(y, 10)));
};

const TavoitteetPaneeli = ({
    state,
    data,
    updateData,
    updateAutoText,
    updateNotes,
    dbPhrases,
    actions,
    globalSignals = {}
}) => {
    const { buildSentence } = useSmartText();
    const [activeTags, setActiveTags] = useState([]);
    const [activeTyotapaKeys, setActiveTyotapaKeys] = useState([]);
    const [activeTyomuotoKey, setActiveTyomuotoKey] = useState('');
    const [activeTyoymparistoKey, setActiveTyoymparistoKey] = useState('');
    const [includeRecentEdu, setIncludeRecentEdu] = useState(false);
    const [includeAbortedEdu, setIncludeAbortedEdu] = useState(false);
    const [hasAutoCheckedEdu, setHasAutoCheckedEdu] = useState(false);

    const lastSyncedTyomuotoRef = useRef('');
    const lastSyncedTyoymparistoRef = useRef('');

    const hakuPhrases = useMemo(() => dbPhrases.filter((p) => p.grouping_key === 'vahvuus_haku'), [dbPhrases]);
    const estePhrases = useMemo(() => dbPhrases.filter((p) => p.grouping_key === 'este_haku'), [dbPhrases]);
    const tyotapaPhrases = useMemo(() => dbPhrases.filter((p) => p.grouping_key === 'vahvuus_tyotapa'), [dbPhrases]);
    const tyomuotoPhrases = useMemo(() => dbPhrases.filter((p) => p.grouping_key === 'tyoskentelymuoto'), [dbPhrases]);
    const tyoymparistoPhrases = useMemo(() => dbPhrases.filter((p) => p.grouping_key === 'tyoymparisto'), [dbPhrases]);

    const onYrittajyysKiinnostus = useMemo(
        () =>
            Object.keys(globalSignals).some(
                (key) =>
                    isSignalActive(globalSignals, key) &&
                    (key.toLowerCase().includes('yritta') || key.toLowerCase().includes('yritys')) &&
                    !key.toLowerCase().includes('ei_yritt')
            ),
        [globalSignals]
    );

    const onHyvatDigitaidot = isSignalActive(globalSignals, 'hyvat_digitaidot');
    const onHeikotDigitaidot =
        isSignalActive(globalSignals, 'puutteelliset_digitaidot') ||
        isSignalActive(globalSignals, 'ei_pankkitunnuksia') ||
        state?.['custom-digitaidot'] === 'heikot';

    const vaihtoehtoisetAlat = useMemo(() => {
        try {
            const raw = state?.['custom-vaihtoehtoiset_ammatit'];
            return raw ? JSON.parse(raw) : [];
        } catch (e) {
            return [];
        }
    }, [state]);

    const valitutEscoTaidot = useMemo(() => {
        try {
            const raw = state?.['custom-valitut_esco_taidot'];
            return raw ? JSON.parse(raw) : [];
        } catch (e) {
            return [];
        }
    }, [state]);

    // Analysoidaan opinnot: 2 vuoden sisällä suoritetut sekä keskeytyneet
    const educationInsights = useMemo(() => {
        const currentYear = new Date().getFullYear();
        const recent = [];
        const aborted = [];

        const list = Array.isArray(state?.sessionEducations) ? state.sessionEducations : [];
        list.forEach((edu) => {
            const tutkinto = (edu?.data?.tutkinto || edu?.tutkinto || '').trim();
            const vuosiRaw = edu?.data?.vuosi || edu?.vuosi || '';
            const isAborted =
                edu?.data?.valmis === false ||
                edu?.valmis === false ||
                tutkinto.toLowerCase().includes('keskeyt');

            if (isAborted && tutkinto) {
                aborted.push(tutkinto);
                return;
            }

            const year = extractLatestYear(vuosiRaw) || extractLatestYear(tutkinto);
            if (tutkinto && year && currentYear - year <= 2 && year <= currentYear + 1) {
                recent.push({ tutkinto, year });
            }
        });

        if (recent.length === 0 && state?.['custom-koulutus']) {
            const rawKoulutus = String(state['custom-koulutus']).trim();
            const year = extractLatestYear(rawKoulutus);
            if (year && currentYear - year <= 2 && year <= currentYear + 1) {
                recent.push({ tutkinto: rawKoulutus, year });
            }
        }

        return { recent, aborted };
    }, [state?.sessionEducations, state?.['custom-koulutus']]);

    useEffect(() => {
        if (!hasAutoCheckedEdu && (educationInsights.recent.length > 0 || educationInsights.aborted.length > 0)) {
            if (educationInsights.recent.length > 0) {
                setIncludeRecentEdu(true);
                if (actions?.setSignal) actions.setSignal('tuore_tutkinto_2v', true);
            }
            if (educationInsights.aborted.length > 0) {
                setIncludeAbortedEdu(true);
                if (actions?.setSignal) actions.setSignal('keskeytyneet_opinnot', true);
            }
            setHasAutoCheckedEdu(true);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [educationInsights, hasAutoCheckedEdu]);

    useEffect(() => {
        const recentSummary = includeRecentEdu && educationInsights.recent.length > 0
            ? educationInsights.recent.map((r) => `${r.tutkinto} (${r.year})`).join(', ')
            : '';
        if (data.tuoreTutkinto !== recentSummary) {
            updateData('tuoreTutkinto', recentSummary);
        }
        if (data.keskeytyneetOpinnot !== (includeAbortedEdu && educationInsights.aborted.length > 0)) {
            updateData('keskeytyneetOpinnot', includeAbortedEdu && educationInsights.aborted.length > 0);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [includeRecentEdu, includeAbortedEdu, educationInsights]);

    useEffect(() => {
        const allTargetPhrases = [...hakuPhrases, ...estePhrases];
        if (globalSignals && allTargetPhrases.length > 0) {
            const imuroidutTags = allTargetPhrases
                .filter((phrase) => isSignalActive(globalSignals, phrase.phrase_key))
                .map((phrase) => ({ id: phrase.phrase_key, frag: phrase.base_text }));

            if (imuroidutTags.length > 0) {
                setActiveTags((prev) => {
                    const prevIds = prev.map((t) => t.id).sort().join(',');
                    const newIds = imuroidutTags.map((t) => t.id).sort().join(',');
                    return prevIds === newIds ? prev : imuroidutTags;
                });
            }
        }
    }, [globalSignals, hakuPhrases, estePhrases]);

    useEffect(() => {
        if (globalSignals && tyotapaPhrases.length > 0) {
            const synced = tyotapaPhrases
                .filter((p) => isSignalActive(globalSignals, p.phrase_key))
                .map((p) => p.phrase_key);
            if (synced.length > 0) {
                setActiveTyotapaKeys((prev) => {
                    const merged = Array.from(new Set([...prev, ...synced]));
                    return merged.length === prev.length ? prev : merged;
                });
            }
        }
    }, [globalSignals, tyotapaPhrases]);

    useEffect(() => {
        if (globalSignals && tyomuotoPhrases.length > 0) {
            const found = tyomuotoPhrases.find((p) => isSignalActive(globalSignals, p.phrase_key));
            const nextKey = found ? found.phrase_key : '';
            if (nextKey !== lastSyncedTyomuotoRef.current) {
                lastSyncedTyomuotoRef.current = nextKey;
                setActiveTyomuotoKey(nextKey);
            }
        }
    }, [globalSignals, tyomuotoPhrases]);

    useEffect(() => {
        if (globalSignals && tyoymparistoPhrases.length > 0) {
            const found = tyoymparistoPhrases.find((p) => isSignalActive(globalSignals, p.phrase_key));
            const nextKey = found ? found.phrase_key : '';
            if (nextKey !== lastSyncedTyoymparistoRef.current) {
                lastSyncedTyoymparistoRef.current = nextKey;
                setActiveTyoymparistoKey(nextKey);
            }
        }
    }, [globalSignals, tyoymparistoPhrases]);

    useEffect(() => {
        const selectedTexts = tyotapaPhrases
            .filter((p) => activeTyotapaKeys.includes(p.phrase_key))
            .map((p) => p.base_text);
        const workArrangementNotes = tyotapaPhrases
            .filter((p) => activeTyotapaKeys.includes(p.phrase_key) && p.metadata?.work_arrangement_note)
            .map((p) => p.metadata.work_arrangement_note);

        updateData('tyotavat', selectedTexts);
        updateData('tyojarjestelyHuomiot', workArrangementNotes);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTyotapaKeys, tyotapaPhrases]);

    useEffect(() => {
        const selectedPhrase = tyomuotoPhrases.find((p) => p.phrase_key === activeTyomuotoKey);
        updateData('tyoskentelymuoto', selectedPhrase ? selectedPhrase.base_text : '');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTyomuotoKey, tyomuotoPhrases]);

    useEffect(() => {
        const selectedPhrase = tyoymparistoPhrases.find((p) => p.phrase_key === activeTyoymparistoKey);
        updateData('tyoymparisto', selectedPhrase ? selectedPhrase.base_text : '');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTyoymparistoKey, tyoymparistoPhrases]);

    const generatedBox1 = useMemo(() => {
        const sentences = [];

        const suuntaId = data.ensisijainenSuunta?.id;
        if (suuntaId === 'avoimet_markkinat') {
            sentences.push(
                onYrittajyysKiinnostus
                    ? 'Asiakkaan ensisijaisena tavoitteena on työllistyä avoimille työmarkkinoille tai työllistää itsensä yrittäjänä.'
                    : 'Asiakkaan ensisijaisena tavoitteena on työllistyä avoimille työmarkkinoille.'
            );
        } else if (suuntaId === 'koulutus_alanvaihto') {
            sentences.push('Asiakkaan ensisijaisena tavoitteena on osaamisen kehittäminen, kouluttautuminen tai alanvaihto.');
        } else if (suuntaId === 'yrittajyys') {
            sentences.push('Asiakkaan ensisijaisena tavoitteena on työllistyä yrittäjänä.');
        } else if (suuntaId === 'tilanteen_selvittely') {
            sentences.push('Tässä vaiheessa ensisijaisena tavoitteena on työkyvyn ja työllistymisen edellytysten tarkempi selvittely.');
        } else if (onYrittajyysKiinnostus) {
            sentences.push('Asiakas on ilmaissut kiinnostusta yrittäjyyteen.');
        }

        const escoNimi = state?.asiakas?.tavoiteammatti_esco_nimi;
        const finescoAla = state?.asiakas?.tavoiteammatti_finesco_ala;

        if (escoNimi && finescoAla && finescoAla !== 'Ei määritelty') {
            sentences.push(`Tavoitealana on ${finescoAla.toLowerCase()} ja tavoiteammattina ${escoNimi.toLowerCase()}.`);
        } else if (escoNimi) {
            sentences.push(`Tavoiteammattina on ${escoNimi.toLowerCase()}.`);
        } else if (finescoAla && finescoAla !== 'Ei määritelty') {
            sentences.push(`Tavoitealana on ${finescoAla.toLowerCase()}.`);
        }

        if (vaihtoehtoisetAlat.length > 0) {
            const alatNimet = vaihtoehtoisetAlat
                .map((a) => (typeof a === 'string' ? a : a?.nimi))
                .filter(Boolean)
                .map((n) => n.toLowerCase());
            if (alatNimet.length > 0) {
                sentences.push(buildSentence(alatNimet, 'Vaihtoehtoisina aloina tai tehtävinä on noussut esiin ', '.'));
            }
        }

        if (includeRecentEdu && educationInsights.recent.length > 0) {
            const titles = educationInsights.recent.map((r) => `${r.tutkinto} (${r.year})`).join(', ');
            sentences.push(`Asiakkaalla on kahden vuoden sisällä suoritettu tutkinto: ${titles}.`);
        }
        if (includeAbortedEdu && educationInsights.aborted.length > 0) {
            sentences.push('Taustalla on keskeytyneitä opintoja, joiden täydentämismahdollisuuksia voidaan arvioida osana suunnitelmaa.');
        }

        if (valitutEscoTaidot.length > 0) {
            sentences.push(`Ammatilliseen ydinosaamiseen kuuluu esimerkiksi: ${valitutEscoTaidot.join(', ')}.`);
        }

        tyotapaPhrases
            .filter((p) => activeTyotapaKeys.includes(p.phrase_key))
            .forEach((p) => {
                if (p.base_text) sentences.push(p.base_text);
            });

        const activeTyomuoto = tyomuotoPhrases.find((p) => p.phrase_key === activeTyomuotoKey);
        if (activeTyomuoto?.base_text) {
            sentences.push(activeTyomuoto.base_text);
        }

        const activeTyoymparisto = tyoymparistoPhrases.find((p) => p.phrase_key === activeTyoymparistoKey);
        if (activeTyoymparisto?.base_text) {
            sentences.push(activeTyoymparisto.base_text);
        }

        const activeVahvuudet = activeTags
            .filter((t) => hakuPhrases.some((p) => p.phrase_key === t.id))
            .map((t) => t.frag);
        const activeEsteet = activeTags
            .filter((t) => estePhrases.some((p) => p.phrase_key === t.id))
            .map((t) => t.frag);

        if (activeVahvuudet.length > 0) {
            sentences.push(buildSentence(activeVahvuudet, 'Työnhaussa hyödynnetään ', '.'));
        }
        if (activeEsteet.length > 0) {
            sentences.push(buildSentence(activeEsteet, 'Omatoimista työnhakua haastaa tällä hetkellä ', '.'));
        }

        if (onHyvatDigitaidot) {
            sentences.push('Asiakkaalla on valmiudet sähköiseen asiointiin ja itsenäiseen tiedonhakuun digitaalisissa kanavissa.');
        } else if (onHeikotDigitaidot) {
            sentences.push('Puutteelliset digitaidot tai puuttuva vahva tunnistautuminen haastavat sähköistä asiointia ja omatoimista työnhakua.');
        }

        return sentences.join(' ').trim();
    }, [
        data.ensisijainenSuunta,
        onYrittajyysKiinnostus,
        state?.asiakas?.tavoiteammatti_esco_nimi,
        state?.asiakas?.tavoiteammatti_finesco_ala,
        vaihtoehtoisetAlat,
        includeRecentEdu,
        includeAbortedEdu,
        educationInsights,
        valitutEscoTaidot,
        tyotapaPhrases,
        activeTyotapaKeys,
        tyomuotoPhrases,
        activeTyomuotoKey,
        tyoymparistoPhrases,
        activeTyoymparistoKey,
        activeTags,
        hakuPhrases,
        estePhrases,
        buildSentence,
        onHyvatDigitaidot,
        onHeikotDigitaidot
    ]);

    useEffect(() => {
        if (data.autoText?.box1 !== generatedBox1) {
            updateAutoText('box1', generatedBox1);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [generatedBox1]);

    const handleSuuntaChange = (opt) => {
        updateData('ensisijainenSuunta', opt);
        if (actions?.setSignal) {
            actions.setSignal('alanvaihto_harkinnassa', opt?.id === 'koulutus_alanvaihto');
        }
    };

    const handleRecentEduToggle = (checked) => {
        setIncludeRecentEdu(checked);
        if (actions?.setSignal) actions.setSignal('tuore_tutkinto_2v', checked);
    };

    const handleAbortedEduToggle = (checked) => {
        setIncludeAbortedEdu(checked);
        if (actions?.setSignal) actions.setSignal('keskeytyneet_opinnot', checked);
    };

    const toggleTag = (phraseKey, baseText) => {
        const exists = activeTags.some((t) => t.id === phraseKey);
        const newTags = exists
            ? activeTags.filter((t) => t.id !== phraseKey)
            : [...activeTags, { id: phraseKey, frag: baseText }];
        setActiveTags(newTags);
        if (actions?.setSignal) actions.setSignal(phraseKey, !exists);
    };

    const toggleTyotapa = (phraseKey) => {
        const exists = activeTyotapaKeys.includes(phraseKey);
        const next = exists
            ? activeTyotapaKeys.filter((k) => k !== phraseKey)
            : [...activeTyotapaKeys, phraseKey];
        setActiveTyotapaKeys(next);
        if (actions?.setSignal) actions.setSignal(phraseKey, !exists);
    };

    const selectTyomuoto = (phraseKey) => {
        const nextKey = activeTyomuotoKey === phraseKey ? '' : phraseKey;
        lastSyncedTyomuotoRef.current = nextKey;
        setActiveTyomuotoKey(nextKey);
        if (actions?.setSignal) {
            tyomuotoPhrases.forEach((p) => {
                actions.setSignal(p.phrase_key, p.phrase_key === nextKey);
            });
        }
    };

    const selectTyoymparisto = (phraseKey) => {
        const nextKey = activeTyoymparistoKey === phraseKey ? '' : phraseKey;
        lastSyncedTyoymparistoRef.current = nextKey;
        setActiveTyoymparistoKey(nextKey);
        if (actions?.setSignal) {
            tyoymparistoPhrases.forEach((p) => {
                actions.setSignal(p.phrase_key, p.phrase_key === nextKey);
            });
        }
    };

    return (
        <div className="panel-gray">
            <h3 className="subsection-title">1. Tavoitteet, osaaminen ja tuoreet opinnot</h3>

            <div style={{ marginBottom: '1.25rem' }}>
                <label className="icon-label" style={{ marginBottom: '0.5rem' }}>
                    <Compass size={16} /> Ensisijainen suunta
                </label>
                <OptionGroup
                    options={SUUNTA_OPTIONS}
                    selectedValue={data.ensisijainenSuunta?.id}
                    onChange={handleSuuntaChange}
                />
            </div>

            <TavoiteAmmattiValitsin
                state={state}
                actions={actions}
                data={data}
                updateData={updateData}
            />

            {/* TUOREET JA KESKEYTYNEET OPINNOT */}
            {(educationInsights.recent.length > 0 || educationInsights.aborted.length > 0) && (
                <div
                    className="card-inner-sm"
                    style={{
                        marginTop: '1.25rem',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        padding: '0.85rem 1rem'
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                        <GraduationCap size={16} className="text-primary" />
                        <strong style={{ fontSize: '0.85rem' }}>Koulutushavainnot profiilista</strong>
                        {educationInsights.recent.length > 0 && (
                            <Badge variant="success">Suoritettu 2 v sisällä</Badge>
                        )}
                        {educationInsights.aborted.length > 0 && (
                            <Badge variant="warning">Keskeytyneitä opintoja</Badge>
                        )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        {educationInsights.recent.length > 0 && (
                            <Checkbox
                                label={`Sisällytä arvioon tuore tutkinto: ${educationInsights.recent.map((r) => `${r.tutkinto} (${r.year})`).join(', ')}`}
                                checked={includeRecentEdu}
                                onChange={handleRecentEduToggle}
                            />
                        )}
                        {educationInsights.aborted.length > 0 && (
                            <Checkbox
                                label={`Sisällytä huomio keskeytyneistä opinnoista (${educationInsights.aborted.join(', ')})`}
                                checked={includeAbortedEdu}
                                onChange={handleAbortedEduToggle}
                            />
                        )}
                    </div>
                </div>
            )}

            {/* DIGITAIDOT */}
            {(onHyvatDigitaidot || onHeikotDigitaidot) && (
                <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="stat-label" style={{ margin: 0 }}>Sähköisen asioinnin valmius:</span>
                    <Badge variant={onHeikotDigitaidot ? 'warning' : 'success'}>
                        {onHeikotDigitaidot ? 'Puutteelliset digitaidot / tunnistautuminen' : 'Hyvät digivalmiudet'}
                    </Badge>
                </div>
            )}

            {/* VOIMAVARAKESKEISET VAHVUUDET JA TYÖSKENTELYTAVAT */}
            {tyotapaPhrases.length > 0 && (
                <div style={{ marginTop: '1.5rem' }}>
                    <label className="icon-label" style={{ marginBottom: '0.2rem' }}>
                        <Sparkles size={15} className="text-primary" /> Työskentelytavat ja vahvuudet (siirtyy myös työnhakuprofiiliin)
                    </label>
                    <span style={{ display: 'block', fontSize: '0.78rem', color: '#64748b', marginBottom: '0.5rem' }}>
                        Valitse mieluiten 2–3 kuvaavinta työnhakuprofiilia varten.
                    </span>
                    <div className="chip-container" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {tyotapaPhrases.map((phrase) => {
                            const isActive = activeTyotapaKeys.includes(phrase.phrase_key);
                            return (
                                <div key={phrase.phrase_key} onClick={() => toggleTyotapa(phrase.phrase_key)} style={{ cursor: 'pointer' }}>
                                    <Tag type={isActive ? 'success' : 'primary'}>
                                        {isActive ? '✓' : '+'} {phrase.short_title}
                                    </Tag>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* TYÖSKENTELYMUOTO JA TYÖYMPÄRISTÖ */}
            {(tyomuotoPhrases.length > 0 || tyoymparistoPhrases.length > 0) && (
                <div className="grid-cols-2" style={{ marginTop: '1.25rem', gap: '1rem' }}>
                    {tyomuotoPhrases.length > 0 && (
                        <div>
                            <label className="icon-label" style={{ marginBottom: '0.45rem' }}>
                                <Users size={15} className="text-primary" /> Työskentelymuoto (valitse yksi tai jätä tyhjäksi)
                            </label>
                            <div className="chip-container" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                {tyomuotoPhrases.map((phrase) => {
                                    const isActive = activeTyomuotoKey === phrase.phrase_key;
                                    return (
                                        <div key={phrase.phrase_key} onClick={() => selectTyomuoto(phrase.phrase_key)} style={{ cursor: 'pointer' }}>
                                            <Tag type={isActive ? 'success' : 'primary'}>
                                                {isActive ? '✓' : '+'} {phrase.short_title}
                                            </Tag>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {tyoymparistoPhrases.length > 0 && (
                        <div>
                            <label className="icon-label" style={{ marginBottom: '0.45rem' }}>
                                <Sun size={15} className="text-primary" /> Työympäristö (ammatillinen mieltymys)
                            </label>
                            <div className="chip-container" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                {tyoymparistoPhrases.map((phrase) => {
                                    const isActive = activeTyoymparistoKey === phrase.phrase_key;
                                    return (
                                        <div key={phrase.phrase_key} onClick={() => selectTyoymparisto(phrase.phrase_key)} style={{ cursor: 'pointer' }}>
                                            <Tag type={isActive ? 'success' : 'primary'}>
                                                {isActive ? '✓' : '+'} {phrase.short_title}
                                            </Tag>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* HAKUKANAVAT */}
            <label className="stat-label" style={{ marginTop: '1.5rem' }}>Hakukanavat ja työnhakutaidot (Vahvuudet)</label>
            <div className="chip-container" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                {hakuPhrases.map((phrase) => {
                    const isActive = activeTags.some((t) => t.id === phrase.phrase_key);
                    return (
                        <div key={phrase.phrase_key} onClick={() => toggleTag(phrase.phrase_key, phrase.base_text)} style={{ cursor: 'pointer' }}>
                            <Tag type={isActive ? 'success' : 'primary'}>
                                {isActive ? '✓' : '+'} {phrase.short_title}
                            </Tag>
                        </div>
                    );
                })}
            </div>

            {/* HAASTEET JA ESTEET */}
            {estePhrases.length > 0 && (
                <>
                    <label className="stat-label" style={{ color: 'var(--color-danger)' }}>Työnhaun haasteet (Esteet)</label>
                    <div className="chip-container" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                        {estePhrases.map((phrase) => {
                            const isActive = activeTags.some((t) => t.id === phrase.phrase_key);
                            return (
                                <div key={phrase.phrase_key} onClick={() => toggleTag(phrase.phrase_key, phrase.base_text)} style={{ cursor: 'pointer' }}>
                                    <Tag type={isActive ? 'danger' : 'secondary'}>
                                        {isActive ? '✓' : '+'} {phrase.short_title}
                                    </Tag>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}

            {/* ESIKATSELU VALINNOISTA */}
            {generatedBox1 && (
                <div style={{ marginBottom: '0.9rem', padding: '0.75rem 0.9rem', backgroundColor: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '0.85rem', color: '#334155', lineHeight: '1.5' }}>
                    <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b', marginBottom: '0.25rem' }}>
                        Valinnoista muodostuva pohja
                    </span>
                    {generatedBox1}
                </div>
            )}

            <label className="icon-label">Omat lisätarkennukset tavoitteista ja osaamisesta</label>
            <textarea
                className="modern-input"
                value={data.notes?.box1 || ''}
                onChange={(e) => updateNotes('box1', e.target.value)}
                placeholder="Kirjoita tarvittaessa vapaita tarkennuksia tavoitteista, opinnoista tai työnhausta..."
                rows={3}
            />
        </div>
    );
};

export default TavoitteetPaneeli;