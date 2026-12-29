// --- src/components/sections/TyollistymisenEdellytykset/MarkkinaArvioPaneeli.jsx ---

import React, { useState, useEffect, useMemo } from 'react';
import { Briefcase, Globe, Car } from 'lucide-react';
import Checkbox from '../../common/Checkbox';
import OptionGroup from '../../common/OptionGroup';
import AlertBox from '../../common/AlertBox';
import Tag from '../../common/Tag';
import Badge from '../../common/Badge';
import { useSmartText } from './useSmartText';
import { formatFinnishList } from '../../../utils/textAggregator';
import { ENTITY_DEFINITIONS } from '../../../data/entityDefinitions';

const isSignalActive = (signals, key) => {
    const val = signals?.[key];
    if (val === true) return true;
    if (val && typeof val === 'object' && val.isMuted === false) return true;
    return false;
};

const REHAB_KEYWORDS = [
    'kuntout', 'tervey', 'lääkär', 'psykolog', 'sosiaali', 'työkyky', 'tym', 'typ', 'nuotti', 'toimintaterap'
];

const isSkillService = (item) => {
    if (item.entity_key === 'kuntouttava_tyotoiminta') return false;
    const text = `${item.entity_key || ''} ${item.nimi || ''}`.toLowerCase();
    return !REHAB_KEYWORDS.some((kw) => text.includes(kw));
};

const isOngoingService = (srv) => {
    const tila = (srv.tila || '').toLowerCase();
    if (tila.includes('päätt') || tila.includes('suoritet') || tila.includes('keskeyt') || tila.includes('peruunt') || tila.includes('ei soveltuva')) {
        return false;
    }
    if (['alkanut', 'käynnissä', 'aktiivinen', 'ohjattu'].some((w) => tila.includes(w))) {
        return true;
    }
    if (srv.loppu) {
        const match = String(srv.loppu).trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
        if (match) {
            const now = new Date();
            now.setHours(0, 0, 0, 0);
            const end = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
            return end >= now;
        }
    }
    return false;
};

const toPartitiveOrAdessive = (label) => {
    const lower = (label || '').toLowerCase();
    if (lower.includes('työvoimakoulutus')) return 'työvoimakoulutuksella';
    if (lower.includes('työkokeilu')) return 'työkokeilulla';
    if (lower.includes('palkkatuki')) return 'palkkatukityöllä';
    if (lower.includes('omaehtoinen opiskelu')) return 'omaehtoisilla opinnoilla';
    if (lower.includes('sivutoiminen opiskelu')) return 'sivutoimisilla opinnoilla';
    if (lower.includes('lyhytkestoinen opiskelu')) return 'lyhytkestoisilla opinnoilla';
    if (lower.includes('valmennus')) return lower.replace(/valmennus$/, 'valmennuksella');
    return `palvelulla (${label})`;
};

const polishMarkkinaArvioGrammar = (text) => {
    if (!text) return '';
    return text
        .replace(/avoimille markkinoille/gi, 'avoimille työmarkkinoille')
        .replace(/\barvioidaan erinomaiset\b/gi, 'arvioidaan erinomaisiksi')
        .replace(/\barvioidaan kohtalaiset\b/gi, 'arvioidaan kohtalaisiksi')
        .replace(/\barvioidaan heikot\b/gi, 'arvioidaan heikoiksi')
        .replace(/Työllistymistä haastaa lisäksi\.?\s*$/i, '')
        .trim();
};

const MarkkinaArvioPaneeli = ({
    data,
    updateData,
    updateAutoText,
    updateNotes,
    dbPhrases,
    actions,
    globalSignals = {},
    masterState = {}
}) => {
    const { buildMarkkinaArvioText } = useSmartText();

    const [activeTags, setActiveTags] = useState([]);
    const [activeMobilityKeys, setActiveMobilityKeys] = useState([]);
    const [excludedServiceIds, setExcludedServiceIds] = useState([]);

    const markkinaPhrases = useMemo(() => dbPhrases.filter((p) => p.grouping_key === 'este_markkina'), [dbPhrases]);
    const mobilityPhrases = useMemo(() => dbPhrases.filter((p) => p.grouping_key === 'liikkuminen_tyomatka'), [dbPhrases]);

    useEffect(() => {
        if (globalSignals && markkinaPhrases.length > 0) {
            const imuroidutTags = markkinaPhrases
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
    }, [globalSignals, markkinaPhrases]);

    useEffect(() => {
        if (globalSignals && mobilityPhrases.length > 0) {
            const synced = mobilityPhrases
                .filter((p) => isSignalActive(globalSignals, p.phrase_key))
                .map((p) => p.phrase_key);
            if (synced.length > 0) {
                setActiveMobilityKeys((prev) => {
                    const merged = Array.from(new Set([...prev, ...synced]));
                    return merged.length === prev.length ? prev : merged;
                });
            }
        }
    }, [globalSignals, mobilityPhrases]);

    useEffect(() => {
        const selectedMobility = mobilityPhrases
            .filter((p) => activeMobilityKeys.includes(p.phrase_key))
            .map((p) => p.base_text);
        updateData('tyomatkaLiikkuminen', selectedMobility);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeMobilityKeys, mobilityPhrases]);

    const hasMobilityConflict =
        activeMobilityKeys.includes('liikkuminen_oma_auto') &&
        activeTags.some((t) => t.id === 'ESTE_LIIKKUVUUS');

    const languageInfo = useMemo(() => {
        const heikkoKieliAvain = Object.keys(globalSignals).find(
            (key) => /^language_fi_a[12]/i.test(key) && isSignalActive(globalSignals, key)
        );
        const manualFi = (masterState['custom-kielitaso_suomi'] || masterState['custom-kielitaso'] || '').trim();
        const isManualLow = /^a[12]/i.test(manualFi);
        const hasInterpreter = isSignalActive(globalSignals, 'osallistuu_tulkki');
        const hasMissingFlag =
            isSignalActive(globalSignals, 'kielitaidon_puute') ||
            isSignalActive(globalSignals, 'kielitaito_heikko') ||
            isSignalActive(globalSignals, 'ESTE_KIELI');

        const isHeikko = Boolean(heikkoKieliAvain || isManualLow || hasInterpreter || hasMissingFlag);
        const taso = heikkoKieliAvain
            ? heikkoKieliAvain.replace('language_fi_', '').toUpperCase().replace('_', '.')
            : manualFi || (hasInterpreter ? 'tulkkitarve' : '');

        return { isHeikko, taso };
    }, [globalSignals, masterState]);

    useEffect(() => {
        if (actions && typeof actions.setSignal === 'function') {
            actions.setSignal('HEIKKO_SUOMEN_KIELI', languageInfo.isHeikko);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [languageInfo.isHeikko]);

    const osaamisPalvelut = useMemo(() => {
        const items = [];
        (masterState.services || []).forEach((s, idx) => {
            const candidate = {
                id: s.id || `srv-${idx}`,
                entity_key: 'asiantuntijapalvelu',
                nimi: s.title || s.nimi || '',
                tila: s.tila || 'Ohjattu',
                alku: s.alku || '',
                loppu: s.loppu || '',
                aika: [s.alku, s.loppu].filter(Boolean).join('–'),
                lisatieto: s.lisatieto || ''
            };
            if (candidate.nimi && isSkillService(candidate)) {
                items.push(candidate);
            }
        });

        (masterState.sessionServices || []).forEach((srv, idx) => {
            const def = ENTITY_DEFINITIONS[srv.entity_key];
            const baseLabel = def ? def.label : (srv.data?.palvelutyyppi || srv.entity_key || '');
            const tarkenne = srv.data?.tarkenne || srv.data?.koulutus || srv.data?.nimi || '';
            const candidate = {
                id: srv.id || `sess-${idx}`,
                entity_key: srv.entity_key,
                nimi: baseLabel,
                tila: srv.meta?.tila || (srv.meta?.isActiveRecord ? 'Käynnissä' : ''),
                alku: srv.data?.alku || '',
                loppu: srv.data?.loppu || '',
                aika: [srv.data?.alku, srv.data?.loppu].filter(Boolean).join('–'),
                lisatieto: tarkenne && tarkenne.toLowerCase() !== baseLabel.toLowerCase() ? tarkenne : ''
            };
            if (candidate.nimi && isSkillService(candidate)) {
                items.push(candidate);
            }
        });

        return items;
    }, [masterState.services, masterState.sessionServices]);

    const valitutOsaamisPalvelut = useMemo(
        () => osaamisPalvelut.filter((p) => !excludedServiceIds.includes(p.id)),
        [osaamisPalvelut, excludedServiceIds]
    );

    useEffect(() => {
        updateData('osaamisenPalvelut', valitutOsaamisPalvelut);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [valitutOsaamisPalvelut]);

    const generatedBox2 = useMemo(() => {
        const tagFragments = activeTags.map((t) => t.frag);
        const parts = [];

        const rawArvio = buildMarkkinaArvioText(
            false,
            data.mahdollisuudet?.label,
            tagFragments
        );
        const baseArvio = polishMarkkinaArvioGrammar(rawArvio);

        if (baseArvio) parts.push(baseArvio);

        mobilityPhrases
            .filter((p) => activeMobilityKeys.includes(p.phrase_key))
            .forEach((p) => {
                if (p.base_text) parts.push(p.base_text);
            });

        if (valitutOsaamisPalvelut.length > 0) {
            const ongoing = valitutOsaamisPalvelut.filter(isOngoingService);
            const past = valitutOsaamisPalvelut.filter((p) => !isOngoingService(p));

            if (ongoing.length > 0) {
                const labels = [...new Set(ongoing.map((p) => toPartitiveOrAdessive(p.nimi)))];
                parts.push(`Asiakas kehittää ja ylläpitää parhaillaan osaamistaan ${formatFinnishList(labels)}.`);
            }
            if (past.length > 0) {
                const labels = [...new Set(past.map((p) => toPartitiveOrAdessive(p.nimi)))];
                parts.push(`Asiakas on kehittänyt osaamistaan aiemmin ${formatFinnishList(labels)}.`);
            }
        }

        if (data.includeLanguageWarning) {
            parts.push('Puutteellinen suomen kielen taito kaventaa tällä hetkellä merkittävästi työllistymismahdollisuuksia avoimilla työmarkkinoilla.');
        }

        return parts.join(' ').trim();
    }, [
        activeTags,
        buildMarkkinaArvioText,
        data.mahdollisuudet,
        mobilityPhrases,
        activeMobilityKeys,
        valitutOsaamisPalvelut,
        data.includeLanguageWarning
    ]);

    useEffect(() => {
        if (data.autoText?.box2 !== generatedBox2) {
            updateAutoText('box2', generatedBox2);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [generatedBox2]);

    const mahdOptions = [
        { id: 'erinomaiset', label: 'Erinomaiset' },
        { id: 'kohtalaiset', label: 'Kohtalaiset' },
        { id: 'heikot', label: 'Heikot' }
    ];

    const toggleTag = (phraseKey, baseText) => {
        const exists = activeTags.some((t) => t.id === phraseKey);
        const newTags = exists
            ? activeTags.filter((t) => t.id !== phraseKey)
            : [...activeTags, { id: phraseKey, frag: baseText }];
        setActiveTags(newTags);
        if (actions?.setSignal) actions.setSignal(phraseKey, !exists);
    };

    const toggleMobility = (phraseKey) => {
        const exists = activeMobilityKeys.includes(phraseKey);
        const next = exists
            ? activeMobilityKeys.filter((k) => k !== phraseKey)
            : [...activeMobilityKeys, phraseKey];
        setActiveMobilityKeys(next);
        if (actions?.setSignal) actions.setSignal(phraseKey, !exists);
    };

    const toggleServiceIncluded = (serviceId, checked) => {
        setExcludedServiceIds((prev) =>
            checked ? prev.filter((id) => id !== serviceId) : [...prev, serviceId]
        );
    };

    const handleLanguageToggle = (checked) => {
        updateData('includeLanguageWarning', checked);
        if (actions?.setSignal) actions.setSignal('ESTE_KIELI', checked);
    };

    return (
        <div className="panel-gray">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                <h3 className="subsection-title" style={{ margin: 0 }}>
                    2. Työllistymismahdollisuudet ja osaamisen kehittäminen
                </h3>
                {data.tyottomyydenKestoKk >= 12 && (
                    <Badge variant="warning">Työttömyyden kesto: {data.tyottomyydenKestoKk} kk (käsitellään kohdassa 3)</Badge>
                )}
            </div>

            {languageInfo.isHeikko && (
                <AlertBox type="warning" customStyle={{ marginBottom: '1rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <span>
                            <strong><Globe size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} /> Kielitaitohuomio:</strong>{' '}
                            Asiakkaan suomen kielen taito on arvioitu puutteelliseksi{languageInfo.taso ? ` (${languageInfo.taso})` : ''}.
                        </span>
                        <Checkbox
                            label="Sisällytä kielimuuri työmarkkina-arvioon (asettaa ESTE_KIELI -signaalin)"
                            checked={Boolean(data.includeLanguageWarning)}
                            onChange={handleLanguageToggle}
                        />
                    </div>
                </AlertBox>
            )}

            <label className="stat-label">Lähiaikojen työllistymismahdollisuudet (Lakisääteinen arvio)</label>
            <OptionGroup
                options={mahdOptions}
                selectedValue={data.mahdollisuudet?.id}
                onChange={(opt) => updateData('mahdollisuudet', opt)}
            />

            {/* OSAAMISTA KEHITTÄVÄT PALVELUT */}
            {osaamisPalvelut.length > 0 && (
                <div
                    className="card-inner-sm"
                    style={{
                        marginTop: '1.25rem',
                        marginBottom: '1.25rem',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        padding: '0.85rem 1rem'
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem', flexWrap: 'wrap' }}>
                        <Briefcase size={16} className="text-primary" />
                        <strong style={{ fontSize: '0.85rem' }}>Osaamisen kehittäminen palveluilla (valitse arvioon)</strong>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        {osaamisPalvelut.map((srv) => {
                            const included = !excludedServiceIds.includes(srv.id);
                            const ongoing = isOngoingService(srv);
                            const detailText = [srv.aika, srv.lisatieto].filter(Boolean).join(' • ');
                            return (
                                <div
                                    key={srv.id}
                                    style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: '0.75rem',
                                        backgroundColor: '#fff',
                                        padding: '0.5rem 0.75rem',
                                        borderRadius: '6px',
                                        border: '1px solid #e2e8f0'
                                    }}
                                >
                                    <Checkbox
                                        label={`${srv.nimi}${detailText ? ` (${detailText})` : ''}`}
                                        checked={included}
                                        onChange={(checked) => toggleServiceIncluded(srv.id, checked)}
                                    />
                                    <Badge variant={ongoing ? 'success' : 'muted'}>
                                        {srv.tila || (ongoing ? 'Käynnissä' : 'Päättynyt')}
                                    </Badge>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* TYÖMATKALIIKKUMINEN JA ALUEELLINEN LIIKKUVUUS */}
            {mobilityPhrases.length > 0 && (
                <div style={{ marginTop: '1.25rem' }}>
                    <label className="icon-label" style={{ marginBottom: '0.45rem' }}>
                        <Car size={15} className="text-primary" /> Työmatkaliikkuminen ja alueellinen liikkuvuus (siirtyy myös työnhakuprofiiliin)
                    </label>
                    <div className="chip-container" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {mobilityPhrases.map((phrase) => {
                            const isActive = activeMobilityKeys.includes(phrase.phrase_key);
                            return (
                                <div key={phrase.phrase_key} onClick={() => toggleMobility(phrase.phrase_key)} style={{ cursor: 'pointer' }}>
                                    <Tag type={isActive ? 'success' : 'primary'}>
                                        {isActive ? '✓' : '+'} {phrase.short_title}
                                    </Tag>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {hasMobilityConflict && (
                <AlertBox type="warning" customStyle={{ marginTop: '0.85rem' }}>
                    <strong>Ristiriitainen valinta:</strong> Oma auto käytössä ja rajoittunut alueellinen liikkuvuus ovat molemmat valittuina. Tarkista kumpi kuvaa asiakkaan tilannetta paremmin.
                </AlertBox>
            )}

            <label className="stat-label" style={{ marginTop: '1.25rem' }}>Markkinaesteet (Älypalkki)</label>
            <div className="chip-container" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                {markkinaPhrases.map((phrase) => {
                    const isActive = activeTags.some((t) => t.id === phrase.phrase_key);
                    const tagType = isActive ? (phrase.signal_type === 'vahvuus' ? 'success' : 'warning') : 'primary';
                    return (
                        <div key={phrase.phrase_key} onClick={() => toggleTag(phrase.phrase_key, phrase.base_text)} style={{ cursor: 'pointer' }}>
                            <Tag type={tagType}>
                                {isActive ? '✓' : '+'} {phrase.short_title}
                            </Tag>
                        </div>
                    );
                })}
            </div>

            {generatedBox2 && (
                <div style={{ marginBottom: '0.9rem', padding: '0.75rem 0.9rem', backgroundColor: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '0.85rem', color: '#334155', lineHeight: '1.5' }}>
                    <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b', marginBottom: '0.25rem' }}>
                        Valinnoista muodostuva pohja
                    </span>
                    {generatedBox2}
                </div>
            )}

            <label className="icon-label">Omat lisätarkennukset työmarkkinatilanteesta</label>
            <textarea
                className="modern-input"
                value={data.notes?.box2 || ''}
                onChange={(e) => updateNotes('box2', e.target.value)}
                placeholder="Kirjoita tarvittaessa vapaita tarkennuksia alueen työmarkkinatilanteesta tai osaamisen kehittämisestä..."
                rows={3}
            />
        </div>
    );
};

export default MarkkinaArvioPaneeli;