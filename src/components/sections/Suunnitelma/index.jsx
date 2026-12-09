// --- src/components/sections/Suunnitelma/Suunnitelma.jsx ---

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from '../../../utils/supabaseClient';
import { CheckSquare, UserPlus, ClipboardCheck, FileEdit } from 'lucide-react';

// Kontekstit ja apufunktiot
import { useSignal } from '../../signals/useSignal';
import { useSmartText } from '../TyollistymisenEdellytykset/useSmartText';

// Kansion sisäiset komponentit
import Palveluohjaus from './Palveluohjaus';
import Tyonhakuprofiili from './Tyonhakuprofiili';
import SmartSuggestionBox from './SmartSuggestionBox';
import TapaamiskirjausModal from './TapaamiskirjausModal';
import LaheteModal from './LaheteModal';

// Yleiset komponentit
import AlertBox from '../../common/AlertBox';
import Badge from '../../common/Badge';
import Checkbox from '../../common/Checkbox';
import Card from '../../common/Card';
import SmartTextPreview from '../../common/SmartTextPreview';
import Accordion from '../../common/Accordion';
import Button from '../../common/Button';

// Polku C / suunnitelmafraasit, joista halutaan avattava lähetepainike
const PHRASE_REFERRAL_ROLES = {
    osallistuu_terveystarkastukseen: 'terveys_laakari',
    hakeutuu_tyokykyarvioon: 'terveys_laakari',
    tyokyky_haaste: 'terveys_laakari',
    ohjaus_psykologille: 'psykologi',
    ohjaus_sosiaalipalvelut_tym: 'sote_tym'
};

const detectRoleFromText = (title = '', category = '') => {
    const text = `${title} ${category}`.toLowerCase();
    if (text.includes('psykolog') || text.includes('ammatinvalin') || text.includes('uraohjau')) {
        return 'psykologi';
    }
    if (
        text.includes('tervey') ||
        text.includes('lääkär') ||
        text.includes('työkyky') ||
        text.includes('kuntout') ||
        text.includes('toimintaterap')
    ) {
        return 'terveys_laakari';
    }
    if (text.includes('sosiaali') || text.includes('tym') || text.includes('typ') || text.includes('monialai')) {
        return 'sote_tym';
    }
    return 'palveluntuottaja';
};

const mapMetadataTargetToRole = (metaTarget) => {
    if (metaTarget === 'psykologi') return 'psykologi';
    if (metaTarget === 'sote' || metaTarget === 'tym') return 'sote_tym';
    if (metaTarget === 'terveys' || metaTarget === 'laakari') return 'terveys_laakari';
    return 'palveluntuottaja';
};

const Suunnitelma = ({ state, actions }) => {
    const DB_SUUNNITELMA = 'd76dd312-1d0d-442e-bc6a-aefea2a655f8';
    const UI_KEY = 'suunnitelma';
    const KIRJAUS_KEY = 'tapaamiskirjaus';

    const { activeSignals, actions: signalActions } = useSignal();
    const { buildKokoPalveluhistoriaText } = useSmartText();

    const [dbPhrases, setDbPhrases] = useState([]);
    const [referralPhrases, setReferralPhrases] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadedServices, setLoadedServices] = useState([]);
    const [isKirjausModalOpen, setIsKirjausModalOpen] = useState(false);
    const [activeReferralTarget, setActiveReferralTarget] = useState(null);

    const rawValinnat = state[UI_KEY];
    const valinnat = useMemo(() => {
        if (Array.isArray(rawValinnat)) {
            return rawValinnat.reduce((acc, key) => ({ ...acc, [key]: true }), {});
        }
        return rawValinnat || {};
    }, [rawValinnat]);

    const customText = state[`custom-${UI_KEY}`] || '';
    const savedKirjausText = state[`custom-${KIRJAUS_KEY}`] || '';
    const prevTextRef = useRef(null);
    const prevIdsRef = useRef(null);

    useEffect(() => {
        const fetchSuunnitelmaPhrases = async () => {
            try {
                const [phrasesRes, triggersRes, refPhrasesRes] = await Promise.all([
                    supabase.from('phrases').select('*').eq('section_id', DB_SUUNNITELMA),
                    supabase.from('phrase_triggers').select('*'),
                    supabase
                        .from('phrases')
                        .select('*')
                        .in('grouping_key', ['lahete_tavoite', 'lahete_kysymys'])
                        .order('priority_score', { ascending: true })
                ]);
                if (phrasesRes.error) throw phrasesRes.error;

                const rawPhrases = phrasesRes.data || [];
                const rawTriggers = triggersRes.data || [];

                const formattedPhrases = rawPhrases.map((p) => ({
                    id: p.phrase_key,
                    avainsana: p.phrase_key,
                    teksti: p.base_text,
                    lyhenne: p.short_title,
                    ryhma: p.grouping_key,
                    priority: p.priority_score,
                    metadata: p.metadata || {},
                    triggerit: rawTriggers.filter((t) => t.phrase_id === p.id)
                }));
                setDbPhrases(formattedPhrases);

                if (!refPhrasesRes.error && refPhrasesRes.data) {
                    setReferralPhrases(refPhrasesRes.data);
                }
            } catch (err) {
                console.error('Virhe Suunnitelma-haussa:', err);
            } finally {
                setLoading(false);
            }
        };
        fetchSuunnitelmaPhrases();
    }, []);

    const handleTogglePhrase = (id, isChecked) => {
        const newValinnat = { ...valinnat };
        const setSignalContext = signalActions?.setSignal || actions.setSignal;

        if (isChecked) {
            newValinnat[id] = true;
            if (setSignalContext) setSignalContext(id, true);
        } else {
            delete newValinnat[id];
            if (setSignalContext) setSignalContext(id, false);
        }

        if (actions.updateSectionData) actions.updateSectionData(UI_KEY, newValinnat);
        else if (actions.updateSection) actions.updateSection(UI_KEY, newValinnat);
    };

    const handleTogglePath = (phrasesToToggle) => {
        const newValinnat = { ...valinnat };
        const setSignalContext = signalActions?.setSignal || actions.setSignal;

        phrasesToToggle.forEach((p) => {
            newValinnat[p.id] = true;
            if (setSignalContext) setSignalContext(p.id, true);
        });

        if (actions.updateSectionData) actions.updateSectionData(UI_KEY, newValinnat);
        else if (actions.updateSection) actions.updateSection(UI_KEY, newValinnat);
    };

    const handledSignals = useRef(new Set());
    useEffect(() => {
        Object.entries(activeSignals).forEach(([key, isActive]) => {
            if (isActive && !handledSignals.current.has(key)) {
                const matchingPhrase = dbPhrases.find((p) => p.triggerit?.some((t) => t.signal_key === key));
                if (matchingPhrase && !valinnat[matchingPhrase.id]) {
                    handleTogglePhrase(matchingPhrase.id, true);
                }
                handledSignals.current.add(key);
            }
        });
        // eslint-disable-next-line
    }, [activeSignals, dbPhrases]);

    const activeServices = useMemo(
        () => loadedServices.filter((service) => valinnat[service.id]),
        [loadedServices, valinnat]
    );
    const hardServices = activeServices.filter((s) => s.hard_service);

    const activePhrases = useMemo(() => {
        const list = dbPhrases.filter((phrase) => valinnat[phrase.id]);
        list.sort((a, b) => (parseInt(b.priority) || 0) - (parseInt(a.priority) || 0));
        return list;
    }, [dbPhrases, valinnat]);

    // Yhdistetty lähetelista: Palveluohjauksen requires_referral + Polku C:n lähetefraasit
    const referralTargets = useMemo(() => {
        const targets = [];

        activeServices
            .filter((s) => s.requires_referral)
            .forEach((s) => {
                targets.push({
                    id: `service_${s.id}`,
                    refKey: `lahete_${s.id}`,
                    title: s.title,
                    sourceLabel: 'Palveluohjaus',
                    defaultRole: detectRoleFromText(s.title, s.category)
                });
            });

        activePhrases.forEach((p) => {
            const explicitRole = PHRASE_REFERRAL_ROLES[p.id];
            const metaRole = p.metadata?.referral_target
                ? mapMetadataTargetToRole(p.metadata.referral_target)
                : null;
            const role = explicitRole || metaRole;

            if (role) {
                targets.push({
                    id: `phrase_${p.id}`,
                    refKey: `lahete_phrase_${p.id}`,
                    title: p.lyhenne || p.id,
                    sourceLabel: 'Polku C / Toimenpide',
                    defaultRole: role
                });
            }
        });

        return targets;
    }, [activeServices, activePhrases]);

    const jatkuvatPalvelut = useMemo(
        () => (state.services || []).filter((s) => ['alkanut', 'ohjattu'].includes(s.tila?.toLowerCase())),
        [state.services]
    );

    const generatedText = useMemo(() => {
        const tyokokeiluKesto = state.palkkatuki?.tyokokeilu_kesto_kk || 'X';
        const phraseTexts = activePhrases.map((phrase) => phrase.teksti.replace(/\[KESTO_KK\]/g, tyokokeiluKesto));
        const serviceTexts = activeServices.map((service) => service.plan_text);

        const finalTexts = [...phraseTexts, ...serviceTexts];

        if (hardServices.length > 0) {
            const hardTitles = hardServices.map((s) => s.title).join(' ja ');
            finalTexts.push(
                `HUOMIO: Asiakkaalle on suunnitelmassa asetettu velvoittava palvelu (${hardTitles}). Palvelusta kieltäytyminen tai sen keskeyttäminen ilman pätevää syytä voi johtaa työttömyysturvalain mukaiseen seuraamukseen. Työnhakuvelvollisuutta voidaan mahdollisesti alentaa palvelun keston ajaksi.`
            );
        }

        if (jatkuvatPalvelut.length > 0 && buildKokoPalveluhistoriaText) {
            finalTexts.push(`Asiakas jatkaa aiemmin sovituissa palveluissa:\n${buildKokoPalveluhistoriaText(jatkuvatPalvelut)}`);
        }

        return finalTexts.join('\n\n');
    }, [activePhrases, state.palkkatuki, activeServices, hardServices, jatkuvatPalvelut, buildKokoPalveluhistoriaText]);

    const handleMoveText = () => {
        if (!generatedText) return;
        const combinedText = customText ? `${generatedText}\n\n${customText}` : generatedText;
        actions.onUpdateCustomText(UI_KEY, combinedText);
    };

    useEffect(() => {
        const currentText = customText || generatedText;
        const valitutIdList = Object.keys(valinnat).filter((k) => valinnat[k]);

        if (prevTextRef.current !== currentText) {
            actions.onUpdateAsiakas('lopullinen_suunnitelma_teksti', currentText);
            prevTextRef.current = currentText;
        }
        if (prevIdsRef.current !== JSON.stringify(valitutIdList)) {
            actions.onUpdateAsiakas('valitut_palvelut_id', valitutIdList);
            prevIdsRef.current = JSON.stringify(valitutIdList);
        }
    }, [customText, generatedText, valinnat, actions]);

    const groupedPhrases = useMemo(() => {
        const groups = {};
        dbPhrases.forEach((p) => {
            const key = p.ryhma || 'muut';
            if (!groups[key]) groups[key] = [];
            groups[key].push(p);
        });
        return groups;
    }, [dbPhrases]);

    if (loading) return <div className="section-container">Ladataan suunnitelman fraaseja...</div>;

    return (
        <div className="section-container">
            <h2 className="icon-heading">
                <CheckSquare size={28} className="text-primary" />
                Työllistymissuunnitelman kokoaminen
            </h2>

            <div className="mb-6">
                <Tyonhakuprofiili state={state} actions={actions} />
            </div>

            {/* KOMPONENTOITU RATKAISUKESKUS */}
            <SmartSuggestionBox
                activeSignals={activeSignals}
                dbPhrases={dbPhrases}
                onTogglePath={handleTogglePath}
                appState={state}
            />

            <div className="mb-6">
                <Palveluohjaus state={state} actions={actions} onServicesLoaded={setLoadedServices} />
            </div>

            {hardServices.length > 0 && (
                <div className="mb-6">
                    <AlertBox type="warning">
                        <strong>Velvoittava palvelu valittu:</strong> Olet valinnut asiakkaalle velvoittavan palvelun. Palvelusta kieltäytyminen ilman pätevää syytä voi johtaa työttömyysturvalain mukaiseen seuraamukseen.
                    </AlertBox>
                </div>
            )}

            {/* KOMPAKTI LÄHETE-KESKUS (Avaa napista LaheteModalin) */}
            {referralTargets.length > 0 && (
                <Card variant="info" title="Lähetteet ja tilaukset ammattilaisille" icon={UserPlus} className="mb-6">
                    <p style={{ fontSize: '0.875rem', marginBottom: '1rem', color: 'var(--color-text-secondary)' }}>
                        Avaa lähete-editori alla olevasta painikkeesta. Modaali tiivistää 33 § -arviosta vain vastaanottajalle olennaiset tiedot.
                    </p>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                        {referralTargets.map((target) => {
                            const hasSavedDraft = Boolean(state[`custom-${target.refKey}`]?.trim());
                            return (
                                <div
                                    key={target.id}
                                    style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: '0.75rem',
                                        flexWrap: 'wrap',
                                        backgroundColor: '#fff',
                                        border: '1px solid #e2e8f0',
                                        borderRadius: '8px',
                                        padding: '0.75rem 1rem'
                                    }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                        <strong style={{ color: 'var(--color-text-primary)' }}>{target.title}</strong>
                                        <Badge variant="secondary">{target.sourceLabel}</Badge>
                                        {hasSavedDraft && <Badge variant="success">Luonnos tallennettu</Badge>}
                                    </div>

                                    <Button
                                        variant={hasSavedDraft ? 'secondary' : 'primary'}
                                        size="sm"
                                        icon={FileEdit}
                                        onClick={() => setActiveReferralTarget(target)}
                                    >
                                        {hasSavedDraft ? 'Muokkaa lähetettä' : 'Laadi lähete'}
                                    </Button>
                                </div>
                            );
                        })}
                    </div>
                </Card>
            )}

            <div className="mb-6">
                <h3 className="icon-heading">Käsiohjaus (Kaikki toimenpiteet)</h3>

                <div className="flex-col-gap">
                    {Object.entries(groupedPhrases).map(([group, phrases]) => {
                        const hasSelections = phrases.some((phrase) => valinnat[phrase.id]);

                        return (
                            <div key={group} className="card-inner" style={{ padding: '0.5rem 1.5rem' }}>
                                <Accordion
                                    title={<span style={{ textTransform: 'capitalize', fontSize: '1.1rem' }}>{group.replace(/_/g, ' ')}</span>}
                                    defaultOpen={hasSelections}
                                >
                                    <div className="grid-cols-2-tight" style={{ marginTop: '0.5rem' }}>
                                        {phrases.map((phrase) => (
                                            <Checkbox
                                                key={phrase.id}
                                                label={phrase.lyhenne}
                                                checked={!!valinnat[phrase.id]}
                                                onChange={(isChecked) => handleTogglePhrase(phrase.id, isChecked)}
                                            />
                                        ))}
                                    </div>
                                </Accordion>
                            </div>
                        );
                    })}
                </div>
            </div>

            <SmartTextPreview
                title="Suunnitelmaluonnos"
                text={generatedText}
                onMoveText={handleMoveText}
            />

            <div className="custom-text-container">
                <label htmlFor="suunnitelma-custom-text" className="icon-label">
                    Omat lisäykset ja tarkennukset
                </label>
                <p className="stat-label">Tämä teksti tulostuu lopulliseen suunnitelmaan</p>
                <textarea
                    id="suunnitelma-custom-text"
                    rows="8"
                    value={customText}
                    onChange={(e) => actions.onUpdateCustomText(UI_KEY, e.target.value)}
                    placeholder="Kirjoita tähän vapaata tekstiä..."
                    style={{ marginTop: '0.5rem', fontFamily: 'var(--font-sans)', lineHeight: '1.6' }}
                />
            </div>

            <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'flex-end' }}>
                <Button
                    variant="primary"
                    onClick={() => setIsKirjausModalOpen(true)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
                >
                    <ClipboardCheck size={18} />
                    {savedKirjausText.trim() ? 'Muokkaa tapaamiskirjausta' : 'Luo tapaamiskirjaus'}
                </Button>
            </div>

            <TapaamiskirjausModal
                isOpen={isKirjausModalOpen}
                onClose={() => setIsKirjausModalOpen(false)}
                activeServices={activeServices}
                activePhrases={activePhrases}
                jatkuvatPalvelut={jatkuvatPalvelut}
                activeSignals={activeSignals}
                savedText={savedKirjausText}
                onSaveText={(newText) => actions.onUpdateCustomText(KIRJAUS_KEY, newText)}
            />

            <LaheteModal
                isOpen={Boolean(activeReferralTarget)}
                onClose={() => setActiveReferralTarget(null)}
                target={activeReferralTarget}
                state={state}
                referralPhrases={referralPhrases}
                savedText={activeReferralTarget ? (state[`custom-${activeReferralTarget.refKey}`] || '') : ''}
                onSaveText={(newText) => {
                    if (activeReferralTarget) {
                        actions.onUpdateCustomText(activeReferralTarget.refKey, newText);
                    }
                }}
            />
        </div>
    );
};

export default Suunnitelma;