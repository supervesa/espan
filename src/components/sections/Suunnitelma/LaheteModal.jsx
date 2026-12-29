// --- src/components/sections/Suunnitelma/LaheteModal.jsx ---

import React, { useState, useEffect, useMemo } from 'react';
import { UserPlus, Sparkles, FileText, RotateCcw } from 'lucide-react';
import { supabase } from '../../../utils/supabaseClient';
import { postNightfright } from '../../../utils/nightfright';

import Modal from '../../common/Modal';
import OptionGroup from '../../common/OptionGroup';
import Tag from '../../common/Tag';
import Badge from '../../common/Badge';
import Button from '../../common/Button';
import CopyButton from '../../common/CopyButton';
import AlertBox from '../../common/AlertBox';
import AILoadingSpinner from '../../common/AILoadingSpinner';

const ROLE_OPTIONS = [
    { id: 'terveys_laakari', label: 'Terveystarkastus / Lääkäri' },
    { id: 'psykologi', label: 'Ammatinvalintapsykologi' },
    { id: 'sote_tym', label: 'Sosiaalipalvelut / TYM' },
    { id: 'palveluntuottaja', label: 'Palveluntuottaja / Valmennus' }
];

const FALLBACK_QUESTIONS = {
    sote_tym: [
        {
            id: 'fb_tym_arvio',
            short_title: 'Monialainen palvelutarpeen arvio',
            base_text: 'Pyydämme monialaista palvelutarpeen arviointia (TYM) pitkittyneen työttömyyden ja elämäntilanteen tukitarpeiden kartoittamiseksi.'
        },
        {
            id: 'fb_sote_arki',
            short_title: 'Arjen hallinnan ja toimeentulon tuki',
            base_text: 'Pyydämme sosiaalipalveluiden arviota asiakkaan arjen hallinnan, asumisen tai taloustilanteen tukemiseksi.'
        },
        {
            id: 'fb_kuntouttava',
            short_title: 'Kuntouttavan työtoiminnan arvio',
            base_text: 'Pyydämme arviota kuntouttavan työtoiminnan tai sosiaalisen kuntoutuksen soveltuvuudesta ja oikea-aikaisuudesta.'
        }
    ],
    palveluntuottaja: [
        {
            id: 'fb_valm_tyonhaku',
            short_title: 'Tuki työnhakuun ja työllistymiseen',
            base_text: 'Pyydämme yksilöllistä tukea työnhaun kohdentamiseen, työnhakuasiakirjojen päivittämiseen ja työmahdollisuuksien löytämiseen.'
        },
        {
            id: 'fb_valm_polku',
            short_title: 'Jatkopolun ja osaamisen kartoitus',
            base_text: 'Pyydämme arviota asiakkaan työelämävalmiuksista sekä suositusta jatkopoluksi (työllistyminen, työkokeilu tai koulutus).'
        }
    ]
};

const isSignalActive = (signals, key) => {
    const val = signals?.[key];
    if (val === true) return true;
    if (val && typeof val === 'object' && val.isMuted === false) return true;
    return false;
};

const computeMonthsFromStartDate = (perustiedot) => {
    const dateStr =
        perustiedot?.tyonhaku_alkanut?.muuttujat?.['[PÄIVÄMÄÄRÄ]'] ||
        perustiedot?.tyonhaku_alkanut?.muuttujat?.PÄIVÄMÄÄRÄ ||
        perustiedot?.tyonhaku_alkanut?.muuttujat?.PVM;

    if (!dateStr || typeof dateStr !== 'string') return 0;
    let startDate = null;
    if (dateStr.includes('.')) {
        const parts = dateStr.split('.');
        if (parts.length === 3) startDate = new Date(parts[2], parts[1] - 1, parts[0]);
    } else if (dateStr.includes('-')) {
        startDate = new Date(dateStr);
    }

    if (startDate && !isNaN(startDate.getTime())) {
        const today = new Date();
        let months = (today.getFullYear() - startDate.getFullYear()) * 12;
        months -= startDate.getMonth();
        months += today.getMonth();
        if (today.getDate() < startDate.getDate()) months--;
        return Math.max(0, months);
    }
    return 0;
};

const LaheteModal = ({
    isOpen,
    onClose,
    target,
    state,
    referralPhrases = [],
    savedText = '',
    onSaveText
}) => {
    const [selectedRole, setSelectedRole] = useState(ROLE_OPTIONS[0]);
    const [selectedQuestionIds, setSelectedQuestionIds] = useState([]);
    const [customOhje, setCustomOhje] = useState('');
    const [draftText, setDraftText] = useState('');
    const [previousText, setPreviousText] = useState(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const [error, setError] = useState(null);
    const [contextPhrases, setContextPhrases] = useState([]);

    // Haetaan uudet 33 § -fraasiryhmät kerran roolipohjaista lähetesuodatusta varten
    useEffect(() => {
        let isMounted = true;
        const fetchContextPhrases = async () => {
            try {
                const { data, error: dbErr } = await supabase
                    .from('phrases')
                    .select('phrase_key, grouping_key, base_text, metadata, priority_score')
                    .in('grouping_key', [
                        'vahvuus_tyotapa',
                        'tyoskentelymuoto',
                        'tyoymparisto',
                        'liikkuminen_tyomatka',
                        'liikkuminen_hyvinvointi'
                    ])
                    .order('priority_score', { ascending: true });

                if (!dbErr && data && isMounted) {
                    setContextPhrases(data);
                }
            } catch (e) {
                console.error('Virhe lähetteen kontekstifraasien latauksessa:', e);
            }
        };
        fetchContextPhrases();
        return () => {
            isMounted = false;
        };
    }, []);

    const contextData = useMemo(() => {
        const signals = state?.signals || {};
        const arvio33 = (
            state?.['custom-lopullinen_33_arvio'] ||
            state?.['custom-edellytykset'] ||
            ''
        ).trim();

        const koulutukset = [];
        if (Array.isArray(state?.sessionEducations)) {
            state.sessionEducations.forEach((edu) => {
                const tutkinto = edu?.data?.tutkinto || edu?.tutkinto;
                const vuosi = edu?.data?.vuosi || edu?.vuosi;
                if (tutkinto) koulutukset.push(vuosi ? `${tutkinto} (${vuosi})` : tutkinto);
            });
        }
        if (koulutukset.length === 0 && state?.['custom-koulutus']) {
            koulutukset.push(String(state['custom-koulutus']).trim());
        }

        const kestoKk = Math.max(
            Number(state?.asiakas?.tyottomyyden_kesto_kk) || 0,
            computeMonthsFromStartDate(state?.suunnitelman_perustiedot)
        );

        const tkPaavalinta =
            state?.['custom-tyokyky_paavalinta'] ||
            state?.tyokyky?.tyokyky_paavalinta ||
            '';
        const tyokykyParts = [];
        if (
            tkPaavalinta === 'tyokyky_alentunut' ||
            isSignalActive(signals, 'TYOKYKY_ALENTUNUT') ||
            isSignalActive(signals, 'tyokyky_alentunut')
        ) {
            tyokykyParts.push('Alentunut työkyky / osatyökykyisyys');
        } else if (
            tkPaavalinta === 'tyokyky_selvityksessa' ||
            isSignalActive(signals, 'TYOKYKY_SELVITYKSESSA') ||
            isSignalActive(signals, 'tyokyky_selvityksessa')
        ) {
            tyokykyParts.push('Työkyky selvityksessä');
        }
        if (isSignalActive(signals, 'tyokyky_oma_arvio_matala')) {
            tyokykyParts.push('Oma arvio työkyvystä matala (≤ 5/10)');
        }
        const tyokyky = tyokykyParts.join(', ');

        // Asiointihuomiot: tarkka kielitaso ilman ristiriitaista "puutteellinen"-leimaa
        const asiointihuomiot = [];
        if (isSignalActive(signals, 'osallistuu_tulkki')) {
            const tulkkiKieli =
                state?.suunnitelman_perustiedot?.osallistuu_tulkki?.muuttujat?.KIELI ||
                state?.['custom-tulkkikieli'] ||
                '';
            asiointihuomiot.push(tulkkiKieli ? `Tulkkitarve (${tulkkiKieli})` : 'Tulkkitarve');
        }

        const manualFi = (state?.['custom-kielitaso_suomi'] || state?.['custom-kielitaso'] || '').trim();
        const fiSignalKey = Object.keys(signals).find(
            (k) => k.startsWith('language_fi_') && isSignalActive(signals, k)
        );
        const detectedLevel =
            manualFi ||
            (fiSignalKey ? fiSignalKey.replace('language_fi_', '').toUpperCase().replace('_', '.') : '');

        const hasLanguageRestriction =
            isSignalActive(signals, 'HEIKKO_SUOMEN_KIELI') ||
            isSignalActive(signals, 'kielitaidon_puute') ||
            isSignalActive(signals, 'ESTE_KIELI');

        if (detectedLevel) {
            if (/^[ab]/i.test(detectedLevel) || hasLanguageRestriction) {
                asiointihuomiot.push(`Suomen kielitaito ${detectedLevel}`);
            }
        } else if (hasLanguageRestriction) {
            asiointihuomiot.push('Suomen kielitaito puutteellinen');
        }

        if (
            isSignalActive(signals, 'puutteelliset_digitaidot') ||
            isSignalActive(signals, 'ei_pankkitunnuksia') ||
            state?.['custom-digitaidot'] === 'heikot'
        ) {
            asiointihuomiot.push('Puutteelliset digitaidot tai puuttuva vahva tunnistautuminen');
        }

        const palveluhistoria = [];
        (state?.services || []).forEach((s) => {
            if (s.title) {
                palveluhistoria.push(`${s.title}${s.tila ? ` (${s.tila})` : ''}`);
            }
        });
        (state?.sessionServices || []).forEach((srv) => {
            const nimi = srv.data?.palvelutyyppi || srv.data?.tarkenne || srv.data?.nimi || srv.entity_key;
            const aika = [srv.data?.alku, srv.data?.loppu].filter(Boolean).join('–');
            const tila = srv.meta?.tila || '';
            if (nimi) {
                const detail = [aika, tila].filter(Boolean).join(', ');
                palveluhistoria.push(detail ? `${nimi} (${detail})` : nimi);
            }
        });

        // Uudet rakenteiset 33 § -valinnat roolipohjaista karsintaa varten
        const activeByGroup = (groupKey) =>
            contextPhrases.filter(
                (p) => p.grouping_key === groupKey && isSignalActive(signals, p.phrase_key)
            );

        const activeTyotapaPhrases = activeByGroup('vahvuus_tyotapa');
        const tyotavat = activeTyotapaPhrases.map((p) => p.base_text).filter(Boolean);
        const tyojarjestelyHuomiot = activeTyotapaPhrases
            .map((p) => p.metadata?.work_arrangement_note)
            .filter(Boolean);
        const tyoskentelymuoto = activeByGroup('tyoskentelymuoto')
            .map((p) => p.base_text)
            .filter(Boolean);
        const tyoymparisto = activeByGroup('tyoymparisto')
            .map((p) => p.base_text)
            .filter(Boolean);
        const tyomatkaLiikkuminen = activeByGroup('liikkuminen_tyomatka')
            .map((p) => p.base_text)
            .filter(Boolean);
        const hyvinvointiLiikkuminen = activeByGroup('liikkuminen_hyvinvointi')
            .map((p) => p.base_text)
            .filter(Boolean);

        return {
            arvio33,
            escoAmmatti: state?.asiakas?.tavoiteammatti_esco_nimi || '',
            koulutukset,
            kestoKk: kestoKk || null,
            tyokyky,
            asiointihuomiot,
            palveluhistoria,
            tyotavat,
            tyojarjestelyHuomiot,
            tyoskentelymuoto,
            tyoymparisto,
            tyomatkaLiikkuminen,
            hyvinvointiLiikkuminen
        };
    }, [state, contextPhrases]);

    const availableQuestions = useMemo(() => {
        const roleId = selectedRole?.id || 'palveluntuottaja';
        if (roleId === 'psykologi') {
            return referralPhrases.filter((p) => p.metadata?.target === 'psykologi');
        }
        if (roleId === 'terveys_laakari') {
            return referralPhrases.filter((p) => p.metadata?.target !== 'psykologi');
        }
        const dbMatches = referralPhrases.filter((p) => p.metadata?.target === roleId);
        return dbMatches.length > 0 ? dbMatches : (FALLBACK_QUESTIONS[roleId] || []);
    }, [selectedRole, referralPhrases]);

    const buildLocalDraft = (roleObj, questionTexts) => {
        const sections = [];
        const orderLines =
            questionTexts.length > 0
                ? questionTexts.map((q) => `- ${q}`).join('\n')
                : `- Pyydämme palvelun (${target?.title || roleObj?.label || 'Lähete'}) toteutusta ja arviota asiakkaan tilanteesta.`;

        sections.push(`TILAUS / KYSYMYS:\n${orderLines}`);

        const bg = contextData.arvio33 || 'Ei kirjattua 33 § -arviota.';
        sections.push(`OLENNAINEN TAUSTA:\n${bg}`);

        if (contextData.asiointihuomiot.length > 0) {
            sections.push(`ASIOINTIHUOMIOT:\n${contextData.asiointihuomiot.join(', ')}.`);
        }

        return sections.join('\n\n');
    };

    useEffect(() => {
        if (!isOpen || !target) return;

        const initialRole =
            ROLE_OPTIONS.find((r) => r.id === target.defaultRole) || ROLE_OPTIONS[3];
        setSelectedRole(initialRole);
        setSelectedQuestionIds([]);
        setCustomOhje('');
        setPreviousText(null);
        setError(null);

        if (savedText && savedText.trim()) {
            setDraftText(savedText);
        } else {
            setDraftText(buildLocalDraft(initialRole, []));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, target?.id]);

    const handleRoleChange = (roleObj) => {
        setSelectedRole(roleObj);
        setSelectedQuestionIds([]);
    };

    const toggleQuestion = (qId) => {
        setSelectedQuestionIds((prev) =>
            prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId]
        );
    };

    const selectedQuestionTexts = useMemo(
        () =>
            availableQuestions
                .filter((q) => selectedQuestionIds.includes(q.id))
                .map((q) => q.base_text),
        [availableQuestions, selectedQuestionIds]
    );

    const handleUpdateDraft = (nextText, savePrevious = false) => {
        if (savePrevious && draftText && draftText !== nextText) {
            setPreviousText(draftText);
        }
        setDraftText(nextText);
        if (onSaveText) onSaveText(nextText);
    };

    const handleBuildBasic = () => {
        setError(null);
        const basic = buildLocalDraft(selectedRole, selectedQuestionTexts);
        handleUpdateDraft(basic, true);
    };

    const handleGenerateAi = async () => {
        setIsGenerating(true);
        setError(null);
        try {
            const payload = {
                vastaanottaja_rooli: selectedRole?.id || 'palveluntuottaja',
                palvelu_nimi: target?.title || selectedRole?.label || 'Lähete',
                tilauskysymykset: selectedQuestionTexts,
                arvio_33: contextData.arvio33,
                asiantuntijan_ohje: customOhje.trim(),
                esco_ammatti: contextData.escoAmmatti,
                koulutukset: contextData.koulutukset,
                tyottomyyden_kesto_kk: contextData.kestoKk,
                tyokyky: contextData.tyokyky,
                asiointihuomiot: contextData.asiointihuomiot,
                palveluhistoria: contextData.palveluhistoria,
                tyotavat: contextData.tyotavat,
                tyoskentelymuoto: contextData.tyoskentelymuoto,
                tyoymparisto: contextData.tyoymparisto,
                tyojarjestely_huomiot: contextData.tyojarjestelyHuomiot,
                tyomatka_liikkuminen: contextData.tyomatkaLiikkuminen,
                hyvinvointi_liikkuminen: contextData.hyvinvointiLiikkuminen
            };

            const res = await postNightfright('/python/lahete-story', payload);
            if (res?.lahete) {
                handleUpdateDraft(res.lahete, true);
            }
        } catch (err) {
            console.error('Lähetteen AI-tiivistysvirhe:', err);
            setError(err.message || 'Yhteys Mac Minin rajapintaan epäonnistui.');
        } finally {
            setIsGenerating(false);
        }
    };

    const handleUndo = () => {
        if (previousText === null) return;
        const curr = draftText;
        setDraftText(previousText);
        setPreviousText(curr);
        if (onSaveText) onSaveText(previousText);
    };

    if (!target) return null;

    const showWorkStyleBadge =
        (selectedRole?.id === 'psykologi' || selectedRole?.id === 'palveluntuottaja') &&
        (contextData.tyotavat.length > 0 ||
            contextData.tyoskentelymuoto.length > 0 ||
            contextData.tyoymparisto.length > 0);

    const modalFooter = (
        <>
            <Button variant="secondary" onClick={onClose}>
                Sulje
            </Button>
            <CopyButton textToCopy={draftText} label="Kopioi lähete" />
        </>
    );

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={`Lähete: ${target.title}`}
            icon={UserPlus}
            footer={modalFooter}
            maxWidth="820px"
        >
            {/* VASTAANOTTAJAN ROOLI */}
            <div style={{ marginBottom: '1rem', flexShrink: 0 }}>
                <label className="stat-label" style={{ display: 'block', marginBottom: '0.45rem' }}>
                    Vastaanottajan rooli (karsii epäolennaiset tiedot automaattisesti)
                </label>
                <OptionGroup
                    options={ROLE_OPTIONS}
                    selectedValue={selectedRole?.id}
                    onChange={handleRoleChange}
                />
            </div>

            {/* MUKANA OLEVA KONTEKSTI */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '1rem', flexShrink: 0 }}>
                <Badge variant={contextData.arvio33 ? 'success' : 'warning'}>
                    {contextData.arvio33 ? '✓ 33 § arvio mukana' : '⚠ 33 § arvio tyhjä'}
                </Badge>
                {showWorkStyleBadge && (
                    <Badge variant="success">✓ Työskentelytavat &amp; ympäristö</Badge>
                )}
                {contextData.kestoKk >= 12 && (
                    <Badge variant="warning">Työttömyys: {contextData.kestoKk} kk</Badge>
                )}
                {contextData.tyokyky && selectedRole?.id !== 'palveluntuottaja' && (
                    <Badge variant="info">{contextData.tyokyky}</Badge>
                )}
                {contextData.asiointihuomiot.map((h, i) => (
                    <Badge key={i} variant="warning">! {h}</Badge>
                ))}
            </div>

            {/* VALITTAVAT TILAUSKYSYMYKSET */}
            {availableQuestions.length > 0 && (
                <div style={{ marginBottom: '1rem', flexShrink: 0 }}>
                    <label className="stat-label" style={{ display: 'block', marginBottom: '0.45rem' }}>
                        Valitse tilauskysymykset / lähetteen tavoite
                    </label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                        {availableQuestions.map((q) => {
                            const isActive = selectedQuestionIds.includes(q.id);
                            return (
                                <div key={q.id} onClick={() => toggleQuestion(q.id)} style={{ cursor: 'pointer' }}>
                                    <Tag type={isActive ? 'success' : 'primary'}>
                                        {isActive ? '✓' : '+'} {q.short_title}
                                    </Tag>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* VALINNAINEN LISÄOHJE + TOIMINTONAPIT */}
            <div style={{ marginBottom: '1rem', flexShrink: 0 }}>
                <input
                    type="text"
                    className="form-input"
                    value={customOhje}
                    onChange={(e) => setCustomOhje(e.target.value)}
                    placeholder="Valinnainen lisäohje tai oma kysymys (esim. 'Painota fyysisen työn rajoitteita')..."
                    style={{ fontSize: '0.85rem', marginBottom: '0.75rem' }}
                />

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <Button
                            variant="primary"
                            size="sm"
                            icon={Sparkles}
                            onClick={handleGenerateAi}
                            disabled={isGenerating}
                            style={{ backgroundColor: 'var(--color-ai)', borderColor: 'var(--color-ai)', color: '#ffffff' }}
                        >
                            {isGenerating ? 'Tiivistetään...' : 'Tiivistä lähete (AI)'}
                        </Button>
                        <Button
                            variant="secondary"
                            size="sm"
                            icon={FileText}
                            onClick={handleBuildBasic}
                            disabled={isGenerating}
                        >
                            Muodosta peruspohja
                        </Button>
                    </div>

                    {previousText !== null && (
                        <Button
                            variant="ghost"
                            size="sm"
                            icon={RotateCcw}
                            onClick={handleUndo}
                            disabled={isGenerating}
                        >
                            Kumoa
                        </Button>
                    )}
                </div>
            </div>

            {error && (
                <AlertBox type="danger" customStyle={{ marginBottom: '1rem', flexShrink: 0 }}>
                    {error}
                </AlertBox>
            )}

            {/* LÄHETTEEN MUOKATTAVA TEKSTIKENTTÄ */}
            <div style={{ flexShrink: 0, width: '100%' }}>
                <label className="stat-label" style={{ display: 'block', marginBottom: '0.4rem' }}>
                    Lähetteen teksti (muokattavissa ennen kopiointia)
                </label>
                {isGenerating ? (
                    <AILoadingSpinner text="Karsitaan epäolennaiset tiedot ja tiivistetään lähete (Nightfright + Gemini)..." />
                ) : (
                    <textarea
                        className="modern-input text-mono"
                        rows={11}
                        value={draftText}
                        onChange={(e) => handleUpdateDraft(e.target.value, false)}
                        placeholder="Valmis lähete muodostuu tähän. Voit muokata tekstiä vapaasti ennen kopiointia."
                        style={{
                            display: 'block',
                            width: '100%',
                            minHeight: '240px',
                            height: '240px',
                            resize: 'vertical',
                            lineHeight: '1.55',
                            backgroundColor: '#f8fafc'
                        }}
                    />
                )}
            </div>
        </Modal>
    );
};

export default LaheteModal;