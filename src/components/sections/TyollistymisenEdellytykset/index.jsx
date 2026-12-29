// --- src/components/sections/TyollistymisenEdellytykset/index.jsx ---

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Sparkles, Layers, RotateCcw } from 'lucide-react';
import { supabase } from '../../../utils/supabaseClient';
import { postNightfright } from '../../../utils/nightfright';

import TavoitteetPaneeli from './TavoitteetPaneeli';
import MarkkinaArvioPaneeli from './MarkkinaArvioPaneeli';
import ElamantilannePaneeli from './ElamantilannePaneeli';

import Accordion from '../../common/Accordion';
import AILoadingSpinner from '../../common/AILoadingSpinner';
import AlertBox from '../../common/AlertBox';
import Badge from '../../common/Badge';
import Button from '../../common/Button';
import CopyButton from '../../common/CopyButton';

const STRUCTURED_GROUPING_KEYS = new Set([
    'tyokyky_toimenpide',
    'tyokyky_palveluohjaus',
    'vahvuus_tyotapa',
    'tyoskentelymuoto',
    'tyoymparisto',
    'liikkuminen_tyomatka',
    'liikkuminen_hyvinvointi',
    'etuus_vireilla',
    'etuus_hylatty',
    'muut_tuet'
]);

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

const TyollistymisenEdellytykset = ({ state, actions }) => {
    const [phrases, setPhrases] = useState([]);
    const [loading, setLoading] = useState(true);

    const [data, setData] = useState({
        escoNimi: state.asiakas?.tavoiteammatti_esco_nimi || '',
        finescoAla: state.asiakas?.tavoiteammatti_finesco_ala || '',
        ensisijainenSuunta: null,
        mahdollisuudet: null,
        includeLanguageWarning: false,
        tuoreTutkinto: '',
        keskeytyneetOpinnot: false,
        tyottomyydenKestoKk: state.asiakas?.tyottomyyden_kesto_kk || 0,
        onPitkittynyt: false,
        osaamisenPalvelut: [],
        kuntouttavatPalvelut: [],
        soteTarpeet: [],
        vireillaEtuudet: [],
        hylatytEtuudet: [],
        tyokykyKirjaus: '',
        tyokykyLisatieto: '',
        tyokykyToimenpiteet: [],
        tyotavat: [],
        tyojarjestelyHuomiot: [],
        includeTyojarjestelyInBox3: false,
        tyoskentelymuoto: '',
        tyoymparisto: '',
        tyomatkaLiikkuminen: [],
        hyvinvointiLiikkuminen: [],
        autoText: { box1: '', box2: '', box3: '' },
        notes: { box1: '', box2: '', box3: '' }
    });

    const [uraMuistiinpanot, setUraMuistiinpanot] = useState('');

    const [finalArvio, setFinalArvio] = useState(state['custom-lopullinen_33_arvio'] || '');
    const [arvioMode, setArvioMode] = useState(
        state['custom-lopullinen_33_arvio']?.trim() ? 'manual' : 'boxes'
    );
    const [previousArvio, setPreviousArvio] = useState(null);
    const [lastAiFingerprint, setLastAiFingerprint] = useState(null);
    const [aiOhje, setAiOhje] = useState('');
    const [isGeneratingStory, setIsGeneratingStory] = useState(false);
    const [storyError, setStoryError] = useState(null);

    const updateData = useCallback((key, value) => {
        setData((prev) => ({ ...prev, [key]: value }));
    }, []);

    const updateAutoText = useCallback((boxKey, text) => {
        setData((prev) => ({
            ...prev,
            autoText: { ...prev.autoText, [boxKey]: text }
        }));
    }, []);

    const updateNotes = useCallback((boxKey, text) => {
        setData((prev) => ({
            ...prev,
            notes: { ...prev.notes, [boxKey]: text }
        }));
    }, []);

    useEffect(() => {
        const fetchPhrases = async () => {
            try {
                const { data: dbData, error } = await supabase
                    .from('phrases')
                    .select('*')
                    .in('grouping_key', [
                        'vahvuus_haku',
                        'este_haku',
                        'este_markkina',
                        'este_elamantila',
                        'etuus_vireilla',
                        'etuus_hylatty',
                        'muut_tuet',
                        'tyokyky_toimenpide',
                        'tyokyky_palveluohjaus',
                        'vahvuus_tyotapa',
                        'tyoskentelymuoto',
                        'tyoymparisto',
                        'liikkuminen_tyomatka',
                        'liikkuminen_hyvinvointi'
                    ])
                    .order('priority_score', { ascending: true });

                if (!error && dbData) {
                    setPhrases(dbData);
                }
            } catch (e) {
                console.error('Virhe fraasien latauksessa', e);
            } finally {
                setLoading(false);
            }
        };
        fetchPhrases();
    }, []);

    const laskettuKestoKk = useMemo(() => {
        const fromDate = computeMonthsFromStartDate(state.suunnitelman_perustiedot);
        const fromAsiakas = Number(state.asiakas?.tyottomyyden_kesto_kk) || 0;
        return Math.max(fromDate, fromAsiakas);
    }, [state.suunnitelman_perustiedot, state.asiakas?.tyottomyyden_kesto_kk]);

    useEffect(() => {
        if (laskettuKestoKk !== data.tyottomyydenKestoKk) {
            updateData('tyottomyydenKestoKk', laskettuKestoKk);
        }
        if (laskettuKestoKk >= 12 && !data.onPitkittynyt) {
            updateData('onPitkittynyt', true);
            if (actions?.setSignal) actions.setSignal('PITKA_TYOTTOMYYS', true);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [laskettuKestoKk]);

    useEffect(() => {
        const imuroituTeksti = state['custom-edellytykset'];
        if (imuroituTeksti && imuroituTeksti.trim().length > 0) {
            setUraMuistiinpanot((prev) => {
                if (prev.includes(imuroituTeksti.trim())) return prev;
                return prev ? `${prev}\n\n${imuroituTeksti.trim()}` : imuroituTeksti.trim();
            });
            if (actions?.onUpdateCustomText) {
                actions.onUpdateCustomText('edellytykset', '');
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state['custom-edellytykset']]);

    const boxCombined = useMemo(() => {
        const join = (autoStr, noteStr) =>
            [autoStr, noteStr].map((s) => (s || '').trim()).filter(Boolean).join('\n\n');
        return {
            box1: join(data.autoText.box1, data.notes.box1),
            box2: join(data.autoText.box2, data.notes.box2),
            box3: join(data.autoText.box3, data.notes.box3)
        };
    }, [data.autoText, data.notes]);

    const laatikoidenKoonti = useMemo(() => {
        return [boxCombined.box1, boxCombined.box2, boxCombined.box3].filter(Boolean).join('\n\n');
    }, [boxCombined]);

    useEffect(() => {
        if (arvioMode === 'boxes') {
            setFinalArvio(laatikoidenKoonti);
        }
    }, [laatikoidenKoonti, arvioMode]);

    useEffect(() => {
        const nykyinen = state['custom-lopullinen_33_arvio'] || '';
        if (actions?.onUpdateCustomText && finalArvio !== nykyinen) {
            actions.onUpdateCustomText('lopullinen_33_arvio', finalArvio);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [finalArvio]);

    const generatorPayload = useMemo(() => {
        const signals = state.signals || {};

        let vaihtoehtoisetAmmatit = [];
        try {
            const parsed = JSON.parse(state['custom-vaihtoehtoiset_ammatit'] || '[]');
            if (Array.isArray(parsed)) {
                vaihtoehtoisetAmmatit = parsed
                    .map((a) => (typeof a === 'string' ? a : a?.nimi))
                    .filter(Boolean);
            }
        } catch (e) {}

        let escoTaidot = [];
        try {
            const parsed = JSON.parse(state['custom-valitut_esco_taidot'] || '[]');
            if (Array.isArray(parsed)) escoTaidot = parsed.filter(Boolean);
        } catch (e) {}

        const koulutukset = [];
        if (Array.isArray(state.sessionEducations)) {
            state.sessionEducations.forEach((edu) => {
                const tutkinto = edu?.data?.tutkinto || edu?.tutkinto;
                const vuosi = edu?.data?.vuosi || edu?.vuosi;
                if (tutkinto) koulutukset.push(vuosi ? `${tutkinto} (${vuosi})` : tutkinto);
            });
        }
        if (koulutukset.length === 0 && state['custom-koulutus']) {
            koulutukset.push(String(state['custom-koulutus']).trim());
        }

        const patevyydet = [];
        Object.keys(signals).forEach((key) => {
            if (key.startsWith('patevyys_') && isSignalActive(signals, key)) {
                const rawName = key.replace('patevyys_', '').replace(/_/g, ' ');
                const formatted = rawName.charAt(0).toUpperCase() + rawName.slice(1);
                if (!patevyydet.some((p) => p.toLowerCase() === formatted.toLowerCase())) {
                    patevyydet.push(formatted);
                }
            }
        });

        const rawWork = (state['custom-tyotilanne'] || '').trim();
        const tyohistoria = rawWork.includes('Työhistoria:')
            ? rawWork.split('Työhistoria:')[1].trim()
            : rawWork;

        const kieliParts = [];
        const manualFi = (state['custom-kielitaso_suomi'] || state['custom-kielitaso'] || '').trim();
        if (manualFi) kieliParts.push(`Suomi (${manualFi})`);
        const fiSignals = Object.keys(signals)
            .filter((k) => k.startsWith('language_fi_') && isSignalActive(signals, k))
            .map((k) => k.replace('language_fi_', '').replace('_', '.').toUpperCase());
        if (!manualFi && fiSignals.length > 0) kieliParts.push(`Suomi (${fiSignals.join(', ')})`);
        if (isSignalActive(signals, 'osallistuu_tulkki')) kieliParts.push('Tulkkitarve');

        let digitaidot = '';
        if (isSignalActive(signals, 'hyvat_digitaidot')) {
            digitaidot = 'Hyvät valmiudet sähköiseen asiointiin';
        } else if (
            isSignalActive(signals, 'puutteelliset_digitaidot') ||
            isSignalActive(signals, 'ei_pankkitunnuksia') ||
            state['custom-digitaidot'] === 'heikot'
        ) {
            digitaidot = 'Puutteelliset digitaidot tai puuttuva vahva tunnistautuminen';
        }

        // Työkyky-osio (oikea avain custom-tyokyky_paavalinta + oma arvio)
        const tkPaavalinta =
            state['custom-tyokyky_paavalinta'] ||
            state.tyokyky?.tyokyky_paavalinta ||
            '';
        const isOmaArvioMatala = isSignalActive(signals, 'tyokyky_oma_arvio_matala');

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
        if (isOmaArvioMatala) {
            tyokykyParts.push('Asiakkaan oma arvio työkyvystä matala (≤ 5/10)');
        }

        const sv =
            state.suunnitelman_perustiedot?.syntymavuosi?.muuttujat?.['[SYNTYMÄVUOSI]'] ||
            state.suunnitelman_perustiedot?.syntymavuosi?.muuttujat?.SYNTYMÄVUOSI;
        const svNum = sv ? parseInt(String(sv).replace(/\D/g, ''), 10) : null;
        const nuorisotakuu = Boolean(svNum && new Date().getFullYear() - svNum < 25);

        const tyonhakuMuoto = [];
        if (Object.keys(signals).some((k) => isSignalActive(signals, k) && k.toLowerCase().includes('kokoaika'))) {
            tyonhakuMuoto.push('Hakee kokoaikatyötä');
        }

        const etuudet = [];
        if (Object.keys(signals).some((k) => isSignalActive(signals, k) && (k.toLowerCase().includes('työttömyysetuus') || k.toLowerCase().includes('hakee_etuut')))) {
            etuudet.push('Hakee työttömyysetuutta');
        }
        const ttAnswers = state.tyottomyysturva?.answers || {};
        phrases
            .filter((p) => p.grouping_key === 'muut_tuet')
            .forEach((p) => {
                const sigKey = p.metadata?.signal_key;
                if (ttAnswers[p.phrase_key] === true || (sigKey && isSignalActive(signals, sigKey))) {
                    const label = p.short_title || p.base_text;
                    if (label && !etuudet.includes(label)) etuudet.push(label);
                }
            });

        const aktiivisetHuomiot = phrases
            .filter(
                (p) =>
                    !STRUCTURED_GROUPING_KEYS.has(p.grouping_key) &&
                    isSignalActive(signals, p.phrase_key)
            )
            .map((p) => p.short_title || p.base_text)
            .filter(Boolean);

        return {
            box1: boxCombined.box1,
            box2: boxCombined.box2,
            box3: boxCombined.box3,
            ura_muistiinpanot: uraMuistiinpanot,
            asiantuntijan_ohje: aiOhje.trim(),
            ensisijainen_suunta: data.ensisijainenSuunta?.label || '',
            esco_ammatti: state.asiakas?.tavoiteammatti_esco_nimi || data.escoNimi || '',
            finesco_ala:
                state.asiakas?.tavoiteammatti_finesco_ala &&
                state.asiakas.tavoiteammatti_finesco_ala !== 'Ei määritelty'
                    ? state.asiakas.tavoiteammatti_finesco_ala
                    : '',
            vaihtoehtoiset_ammatit: vaihtoehtoisetAmmatit,
            esco_taidot: escoTaidot,
            tyotavat: data.tyotavat || [],
            tyoskentelymuoto: data.tyoskentelymuoto || '',
            tyoymparisto: data.tyoymparisto || '',
            koulutukset,
            tuore_tutkinto: data.tuoreTutkinto || '',
            keskeytyneet_opinnot: Boolean(data.keskeytyneetOpinnot),
            patevyydet,
            tyohistoria,
            digitaidot,
            markkina_arvio: data.mahdollisuudet?.label || '',
            kielitaito: kieliParts.join(', '),
            kielimuuri_arvioon: Boolean(data.includeLanguageWarning),
            tyomatka_liikkuminen: data.tyomatkaLiikkuminen || [],
            tyottomyyden_kesto_kk: data.tyottomyydenKestoKk || null,
            pitkittynyt_tyottomyys: Boolean(data.onPitkittynyt),
            nuorisotakuu,
            tyokyky: tyokykyParts.join(', '),
            tyokyky_kirjaus: data.tyokykyKirjaus || '',
            tyokyky_lisatieto: data.tyokykyLisatieto || '',
            tyokyky_toimenpiteet: data.tyokykyToimenpiteet || [],
            hyvinvointi_liikkuminen: data.hyvinvointiLiikkuminen || [],
            tyojarjestely_huomiot: data.includeTyojarjestelyInBox3 ? (data.tyojarjestelyHuomiot || []) : [],
            tyonhaku_muoto: tyonhakuMuoto,
            etuudet,
            vireilla_etuudet: data.vireillaEtuudet || [],
            hylatyt_etuudet: data.hylatytEtuudet || [],
            sote_tarpeet: data.soteTarpeet || [],
            osaamisen_palvelut: data.osaamisenPalvelut || [],
            kuntouttavat_palvelut: data.kuntouttavatPalvelut || [],
            aktiiviset_huomiot: aktiivisetHuomiot
        };
    }, [state, data, boxCombined, uraMuistiinpanot, aiOhje, phrases]);

    const currentFingerprint = useMemo(
        () => JSON.stringify({ ...generatorPayload, asiantuntijan_ohje: '' }),
        [generatorPayload]
    );
    const isAiOutdated = Boolean(lastAiFingerprint && lastAiFingerprint !== currentFingerprint);

    const handleAssembleFromBoxes = () => {
        if (finalArvio && finalArvio !== laatikoidenKoonti) {
            setPreviousArvio(finalArvio);
        }
        setStoryError(null);
        setArvioMode('boxes');
        setFinalArvio(laatikoidenKoonti);
        setLastAiFingerprint(null);
    };

    const handleGenerateAiStory = async () => {
        setIsGeneratingStory(true);
        setStoryError(null);
        try {
            const res = await postNightfright('/python/edellytykset-story', generatorPayload);
            if (res?.arvio) {
                if (finalArvio && finalArvio !== res.arvio) {
                    setPreviousArvio(finalArvio);
                }
                setFinalArvio(res.arvio);
                setArvioMode('ai');
                setLastAiFingerprint(currentFingerprint);
            }
        } catch (err) {
            console.error('33 § kertomuksen generointivirhe:', err);
            setStoryError(err.message || 'Yhteys Mac Minin rajapintaan epäonnistui.');
        } finally {
            setIsGeneratingStory(false);
        }
    };

    const handleUndo = () => {
        if (previousArvio === null) return;
        const current = finalArvio;
        setFinalArvio(previousArvio);
        setPreviousArvio(current);
        setArvioMode('manual');
    };

    if (loading) return <div className="section-container">Ladataan arviota ja tietokantaa...</div>;

    const totalPalvelut = (data.osaamisenPalvelut?.length || 0) + (data.kuntouttavatPalvelut?.length || 0);
    const hasTyokykyData = Boolean(
        generatorPayload.tyokyky ||
        generatorPayload.tyokyky_kirjaus ||
        generatorPayload.tyokyky_toimenpiteet.length > 0
    );
    const hasTyotavatData = Boolean(
        generatorPayload.tyotavat.length > 0 ||
        generatorPayload.tyoskentelymuoto ||
        generatorPayload.tyoymparisto
    );

    return (
        <section className="section-container">
            <div className="section-header">
                <h2 className="section-title thv-section-title">Työllistymisen edellytysten arviointi (33 §)</h2>
            </div>

            {uraMuistiinpanot && (
                <div style={{ marginBottom: '1.5rem' }}>
                    <Accordion title="URA-tuonnin muistiinpanot (mukana 33 § kertomuksessa)" defaultOpen={false}>
                        <textarea
                            className="modern-input"
                            value={uraMuistiinpanot}
                            onChange={(e) => setUraMuistiinpanot(e.target.value)}
                            rows={4}
                            style={{ marginTop: '0.5rem' }}
                        />
                    </Accordion>
                </div>
            )}

            <TavoitteetPaneeli
                state={state}
                data={data}
                updateData={updateData}
                updateAutoText={updateAutoText}
                updateNotes={updateNotes}
                dbPhrases={phrases}
                actions={actions}
                globalSignals={state.signals || {}}
            />

            <MarkkinaArvioPaneeli
                data={data}
                updateData={updateData}
                updateAutoText={updateAutoText}
                updateNotes={updateNotes}
                dbPhrases={phrases}
                actions={actions}
                globalSignals={state.signals || {}}
                masterState={state}
            />

            <ElamantilannePaneeli
                data={data}
                updateData={updateData}
                updateAutoText={updateAutoText}
                updateNotes={updateNotes}
                dbPhrases={phrases}
                actions={actions}
                globalSignals={state.signals || {}}
                masterState={state}
            />

            <div className="subsection" style={{ marginTop: '3rem', borderTop: '2px solid var(--color-primary)', paddingTop: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <h3 className="subsection-title" style={{ color: 'var(--color-primary)', margin: 0 }}>
                            Lopullinen 33 § asiantuntija-arvio
                        </h3>
                        <Badge variant={arvioMode === 'ai' ? 'primary' : arvioMode === 'manual' ? 'info' : 'secondary'}>
                            {arvioMode === 'ai' ? 'AI-muotoiltu' : arvioMode === 'manual' ? 'Käsin muokattu' : 'Laatikoiden kooste'}
                        </Badge>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {previousArvio !== null && (
                            <Button
                                variant="ghost"
                                size="sm"
                                icon={RotateCcw}
                                onClick={handleUndo}
                                disabled={isGeneratingStory}
                            >
                                Kumoa
                            </Button>
                        )}
                        <Button
                            variant="secondary"
                            size="sm"
                            icon={Layers}
                            onClick={handleAssembleFromBoxes}
                            disabled={isGeneratingStory}
                        >
                            Kokoa laatikoista
                        </Button>
                        <Button
                            variant="primary"
                            size="sm"
                            icon={Sparkles}
                            onClick={handleGenerateAiStory}
                            disabled={isGeneratingStory}
                            style={{ backgroundColor: 'var(--color-ai)', borderColor: 'var(--color-ai)', color: '#ffffff' }}
                        >
                            {isGeneratingStory ? 'Muotoillaan...' : 'Muotoile 33 § kertomukseksi (AI)'}
                        </Button>
                    </div>
                </div>

                {/* LÄHTÖTIETOJEN TILAPALKKI */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '1rem' }}>
                    <Badge variant={generatorPayload.esco_ammatti || generatorPayload.koulutukset.length > 0 ? 'success' : 'muted'}>
                        {generatorPayload.esco_ammatti || generatorPayload.koulutukset.length > 0 ? '✓ Tavoite & koulutus' : 'Tavoite/koulutus puuttuu'}
                    </Badge>
                    {generatorPayload.tuore_tutkinto && (
                        <Badge variant="success">✓ Tuore tutkinto (&lt; 2 v)</Badge>
                    )}
                    {hasTyotavatData && (
                        <Badge variant="success">✓ Työskentelytavat</Badge>
                    )}
                    <Badge variant={generatorPayload.markkina_arvio ? 'success' : 'warning'}>
                        {generatorPayload.markkina_arvio ? `✓ Markkina-arvio: ${generatorPayload.markkina_arvio}` : '⚠ Markkina-arvio puuttuu'}
                    </Badge>
                    {generatorPayload.tyomatka_liikkuminen.length > 0 && (
                        <Badge variant="success">✓ Liikkuvuus</Badge>
                    )}
                    {generatorPayload.tyohistoria && (
                        <Badge variant="success">✓ Työhistoria</Badge>
                    )}
                    {generatorPayload.patevyydet.length > 0 && (
                        <Badge variant="success">✓ Pätevyydet ({generatorPayload.patevyydet.length})</Badge>
                    )}
                    {totalPalvelut > 0 && (
                        <Badge variant="success">✓ Palvelut ({totalPalvelut})</Badge>
                    )}
                    {hasTyokykyData && (
                        <Badge variant="warning">✓ Työkyky-osio</Badge>
                    )}
                    {generatorPayload.hyvinvointi_liikkuminen.length > 0 && (
                        <Badge variant="info">✓ Liikkuminen puheeksi</Badge>
                    )}
                    {generatorPayload.pitkittynyt_tyottomyys && (
                        <Badge variant="warning">✓ Pitkittynyt työttömyys</Badge>
                    )}
                    {generatorPayload.sote_tarpeet.length > 0 && (
                        <Badge variant="warning">✓ Sote/tukitarpeet ({generatorPayload.sote_tarpeet.length})</Badge>
                    )}
                    {generatorPayload.etuudet.length > 0 && (
                        <Badge variant="info">✓ Etuudet</Badge>
                    )}
                </div>

                {/* VALINNAINEN OHJERIVI TEKOÄLYLLE */}
                <div style={{ marginBottom: '1rem' }}>
                    <input
                        type="text"
                        className="form-input"
                        value={aiOhje}
                        onChange={(e) => setAiOhje(e.target.value)}
                        placeholder="Valinnainen ohje tekoälylle (esim. 'Jätä ajokortit mainitsematta' tai 'Tiivistä kahteen kappaleeseen')..."
                        style={{ fontSize: '0.85rem' }}
                    />
                </div>

                {isAiOutdated && (
                    <AlertBox type="warning" customStyle={{ marginBottom: '1rem' }}>
                        Laatikoiden 1–3 tietoja tai signaaleja on muutettu edellisen AI-generoinnin jälkeen. Paina <strong>Muotoile 33 § kertomukseksi (AI)</strong> päivittääksesi tekstin.
                    </AlertBox>
                )}

                {storyError && (
                    <AlertBox type="danger" customStyle={{ marginBottom: '1rem' }}>
                        {storyError}
                    </AlertBox>
                )}

                {isGeneratingStory ? (
                    <AILoadingSpinner text="Kootaan yhtenäistä 33 § asiantuntija-arviota (Nightfright + Gemini)..." />
                ) : (
                    <textarea
                        className="modern-input"
                        value={finalArvio}
                        onChange={(e) => {
                            setArvioMode('manual');
                            setFinalArvio(e.target.value);
                        }}
                        rows={12}
                        placeholder="Lopullinen 33 § arvio muodostuu tähän. Voit koota laatikoiden tekstit, muotoilla niistä yhtenäisen kertomuksen AI:lla ja muokata tekstiä vapaasti."
                        style={{ backgroundColor: '#FFFFFF', lineHeight: '1.6' }}
                    />
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
                    <CopyButton textToCopy={finalArvio} label="Kopioi asiakirjaan" />
                </div>
            </div>
        </section>
    );
};

export default TyollistymisenEdellytykset;