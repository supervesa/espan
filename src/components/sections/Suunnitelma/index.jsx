// --- src/components/sections/Suunnitelma/Suunnitelma.jsx ---

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from '../../../utils/supabaseClient';
import { CheckSquare, AlertTriangle, UserPlus, ClipboardCheck, Plus, RefreshCw } from 'lucide-react';

// Kontekstit ja apufunktiot
import { useSignal } from '../../signals/useSignal';
import { useSmartText } from '../TyollistymisenEdellytykset/useSmartText';

// Kansion sisäiset komponentit
import Palveluohjaus from './Palveluohjaus';
import Tyonhakuprofiili from './Tyonhakuprofiili';
import SmartSuggestionBox from './SmartSuggestionBox';
import TapaamiskirjausModal from './TapaamiskirjausModal';

// Yleiset komponentit
import AlertBox from '../../common/AlertBox';
import Checkbox from '../../common/Checkbox';
import Card from '../../common/Card';
import SmartTextPreview from '../../common/SmartTextPreview';
import Accordion from '../../common/Accordion';
import Button from '../../common/Button';
import CopyButton from '../../common/CopyButton';

const REFERRAL_ORDER_HEADER = 'ASIANTUNTIJAN KYSYMYS TAI TILAUS PALVELUNTUOTTAJALLE:';
const REFERRAL_DIVIDER = '----------------------------------------';

const isPsychologistService = (service) => {
    const text = `${service?.title || ''} ${service?.category || ''}`.toLowerCase();
    return text.includes('psykolog') || text.includes('ammatinvalin') || text.includes('uraohjau');
};

const buildDefaultReferralText = (edellytyksetText) =>
    `TAUSTATIEDOT JA LÄHTÖTILANNE (33 § ARVIO):\n${REFERRAL_DIVIDER}\n${edellytyksetText}\n\n${REFERRAL_ORDER_HEADER}\n${REFERRAL_DIVIDER}\n`;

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
    const referralServices = activeServices.filter((s) => s.requires_referral);

    const activePhrases = useMemo(() => {
        const list = dbPhrases.filter((phrase) => valinnat[phrase.id]);
        list.sort((a, b) => (parseInt(b.priority) || 0) - (parseInt(a.priority) || 0));
        return list;
    }, [dbPhrases, valinnat]);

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

    // 33 § -arvio lähetteiden pohjaksi (ensisijaisesti uusi lopullinen_33_arvio)
    const edellytykset33Text = useMemo(() => {
        const valmis = (state['custom-lopullinen_33_arvio'] || '').trim();
        if (valmis) return valmis;
        const vanha = (state['custom-edellytykset'] || '').trim();
        if (vanha) return vanha;
        return 'Tietoa ei kirjattu 33 § -osioon.';
    }, [state['custom-lopullinen_33_arvio'], state['custom-edellytykset']]);

    const handleAppendReferralPhrase = (refKey, currentText, phraseText) => {
        if (!phraseText || currentText.includes(phraseText)) return;
        const trimmed = currentText.trimEnd();
        const updated = `${trimmed}\n- ${phraseText}\n`;
        actions.onUpdateCustomText(refKey, updated);
    };

    const handleRefreshReferralBackground = (refKey, currentText) => {
        const orderIdx = currentText.indexOf(REFERRAL_ORDER_HEADER);
        if (orderIdx !== -1) {
            const orderSection = currentText.slice(orderIdx);
            const updated = `TAUSTATIEDOT JA LÄHTÖTILANNE (33 § ARVIO):\n${REFERRAL_DIVIDER}\n${edellytykset33Text}\n\n${orderSection}`;
            actions.onUpdateCustomText(refKey, updated);
        } else {
            actions.onUpdateCustomText(refKey, buildDefaultReferralText(edellytykset33Text));
        }
    };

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

            {referralServices.length > 0 && (
                <Card variant="info" title="Generoitavat lähetteet ammattilaisille" icon={UserPlus} className="mb-6">
                    <p style={{ fontSize: '0.875rem', marginBottom: '1rem' }}>
                        Valitsemasi palvelut vaativat tarkan lähetteen. Järjestelmä on tuonut pohjalle automaattisesti lopullisen 33 § -arvion taustatiedoksi.
                    </p>

                    {referralServices.map((s) => {
                        const refKey = `lahete_${s.id}`;
                        const defaultText = buildDefaultReferralText(edellytykset33Text);
                        const currentRefText = state[`custom-${refKey}`] !== undefined ? state[`custom-${refKey}`] : defaultText;
                        const isPsy = isPsychologistService(s);

                        const relevantSnippets = referralPhrases.filter((p) => {
                            const target = p.metadata?.target || '';
                            if (isPsy) return target === 'psykologi';
                            return target !== 'psykologi';
                        });

                        return (
                            <div key={s.id} className="card-inner-sm mb-6">
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                                    <h4 style={{ margin: 0, color: 'var(--color-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                        <span>{s.title}</span>
                                        <span className="tag tag--warning">Tilaus/Lähete</span>
                                    </h4>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        icon={RefreshCw}
                                        onClick={() => handleRefreshReferralBackground(refKey, currentRefText)}
                                        title="Päivitä 33 § arvio taustatietoihin säilyttäen tilauskysymykset"
                                    >
                                        Päivitä 33 § taustatiedot
                                    </Button>
                                </div>

                                {relevantSnippets.length > 0 && (
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.75rem' }}>
                                        {relevantSnippets.map((snippet) => {
                                            const alreadyAdded = currentRefText.includes(snippet.base_text);
                                            return (
                                                <Button
                                                    key={snippet.id}
                                                    variant={alreadyAdded ? 'outline' : 'secondary'}
                                                    size="sm"
                                                    icon={Plus}
                                                    disabled={alreadyAdded}
                                                    onClick={() => handleAppendReferralPhrase(refKey, currentRefText, snippet.base_text)}
                                                >
                                                    {snippet.short_title}
                                                </Button>
                                            );
                                        })}
                                    </div>
                                )}

                                <textarea
                                    className="text-mono"
                                    rows="10"
                                    value={currentRefText}
                                    onChange={(e) => actions.onUpdateCustomText(refKey, e.target.value)}
                                />

                                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                                    <CopyButton textToCopy={currentRefText} label="Kopioi lähete" />
                                </div>
                            </div>
                        );
                    })}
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
        </div>
    );
};

export default Suunnitelma;