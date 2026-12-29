// --- src/components/sections/TyollistymisenEdellytykset/ElamantilannePaneeli.jsx ---

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { HeartPulse, Activity, FileText, Stethoscope, Footprints, Info } from 'lucide-react';
import AlertBox from '../../common/AlertBox';
import Tag from '../../common/Tag';
import Badge from '../../common/Badge';
import Checkbox from '../../common/Checkbox';
import { useSmartText } from './useSmartText';
import { formatFinnishList } from '../../../utils/textAggregator';
import { ENTITY_DEFINITIONS } from '../../../data/entityDefinitions';

const isSignalActive = (signals, key) => {
    const val = signals?.[key];
    if (val === true) return true;
    if (val && typeof val === 'object' && val.isMuted === false) return true;
    return false;
};

const isTyokykyPhraseActive = (masterState, signals, key) => {
    if (isSignalActive(signals, key)) return true;
    const tk = masterState?.tyokyky;
    if (!tk || typeof tk !== 'object') return false;
    if (tk[key] === true) return true;
    if (tk.selected?.[key] === true) return true;
    if (Array.isArray(tk.toimenpiteet) && tk.toimenpiteet.includes(key)) return true;
    if (Array.isArray(tk.palveluohjaukset) && tk.palveluohjaukset.includes(key)) return true;
    return false;
};

const TUKI_SANAKIRJA = {
    'asumistuki': 'asumistukea',
    'toimeentulotuki': 'toimeentulotukea',
    'sairauspäiväraha': 'sairauspäivärahaa',
    'kotihoidon tuki': 'kotihoidon tukea',
    'opintotuki': 'opintotukea',
    'yleistuki': 'yleistukea'
};

const SOTE_SUPPORT_OPTIONS = [
    {
        key: 'toimenpide_terveystarkastus',
        label: 'Työttömän terveystarkastus',
        tyokykyAliases: ['toimenpide_terveystarkastus_osallistuminen'],
        sentence: 'Asiakkaan tilanteessa on arvioitu tarpeelliseksi työttömän terveystarkastus.'
    },
    {
        key: 'toimenpide_laakarin_lahete',
        label: 'Lääkärin työkykyarvio / B-lausunto',
        tyokykyAliases: ['toimenpide_laakarintodistus'],
        sentence: 'Työkyvyn selvittämiseksi on tarve lääkärin työkykyarviolle ja B-lausunnolle.'
    },
    {
        key: 'ohjaus_psykologi',
        label: 'Ammatinvalinta- ja uraohjauspsykologi',
        tyokykyAliases: [],
        sentence: 'Asiakkaalle on arvioitu hyödylliseksi ohjaus ammatinvalinta- ja uraohjauspsykologille.'
    },
    {
        key: 'tarve_sosiaalipalvelut',
        label: 'Sosiaalipalvelut / Monialainen TYM',
        tyokykyAliases: [],
        sentence: 'Asiakkaalla on arvioitu tarve sosiaalipalveluille tai monialaiselle palvelutarpeen arvioinnille (TYM).'
    },
    {
        key: 'tyokyky_selvityksessa',
        label: 'Työkyvyn selvittely / kuntoutustarve',
        tyokykyAliases: ['ohjaus_toimintaterapia', 'toimenpide_terveys_varaus'],
        sentence: 'Asiakkaan työ- ja toimintakyvyn sekä kuntoutustarpeen tarkempi selvittely on tarpeen.'
    }
];

const REHAB_KEYWORDS = [
    'kuntout', 'tervey', 'lääkär', 'psykolog', 'sosiaali', 'työkyky', 'tym', 'typ', 'nuotti', 'toimintaterap'
];

const isRehabOrSupportService = (item) => {
    if (item.entity_key === 'kuntouttava_tyotoiminta') return true;
    const text = `${item.entity_key || ''} ${item.nimi || ''}`.toLowerCase();
    return REHAB_KEYWORDS.some((kw) => text.includes(kw));
};

const ElamantilannePaneeli = ({
    data,
    updateData,
    updateAutoText,
    updateNotes,
    dbPhrases,
    actions,
    globalSignals = {},
    masterState = {}
}) => {
    const { sniffText, buildSentence } = useSmartText();

    const [activeTags, setActiveTags] = useState([]);
    const [activeHyvinvointiKey, setActiveHyvinvointiKey] = useState('');
    const [haistetutSignaalit, setHaistetutSignaalit] = useState([]);
    const [vireillaValitut, setVireillaValitut] = useState([]);
    const [hylattyValitut, setHylattyValitut] = useState([]);
    const [activeSoteKeys, setActiveSoteKeys] = useState([]);
    const [excludedRehabIds, setExcludedRehabIds] = useState([]);
    const [includeBasicContext, setIncludeBasicContext] = useState(true);
    const [includeTyokykyKirjaus, setIncludeTyokykyKirjaus] = useState(true);

    const lastSyncedHyvinvointiRef = useRef('');

    const elamaPhrases = useMemo(() => dbPhrases.filter((p) => p.grouping_key === 'este_elamantila'), [dbPhrases]);
    const hyvinvointiPhrases = useMemo(() => dbPhrases.filter((p) => p.grouping_key === 'liikkuminen_hyvinvointi'), [dbPhrases]);
    const vireillaOptions = useMemo(() => dbPhrases.filter((p) => p.grouping_key === 'etuus_vireilla'), [dbPhrases]);
    const hylattyOptions = useMemo(() => dbPhrases.filter((p) => p.grouping_key === 'etuus_hylatty'), [dbPhrases]);

    // === TYÖKYKY-MODUULIN TILAN LUKU ===
    const tyokykyPaavalinta =
        masterState['custom-tyokyky_paavalinta'] ||
        masterState.tyokyky?.tyokyky_paavalinta ||
        '';

    const isTyokykyAlentunut =
        tyokykyPaavalinta === 'tyokyky_alentunut' ||
        isSignalActive(globalSignals, 'TYOKYKY_ALENTUNUT') ||
        isSignalActive(globalSignals, 'tyokyky_alentunut');

    const isTyokykySelvityksessa =
        tyokykyPaavalinta === 'tyokyky_selvityksessa' ||
        isSignalActive(globalSignals, 'TYOKYKY_SELVITYKSESSA') ||
        isSignalActive(globalSignals, 'tyokyky_selvityksessa');

    const isOmaArvioMatala = isSignalActive(globalSignals, 'tyokyky_oma_arvio_matala');

    const tyokykyLopullinen = (masterState['custom-tyokyky_lopullinen'] || '').trim();
    const tyokykyLisatieto = (masterState['custom-tyokyky_lisatieto'] || '').trim();

    const tyokykyToimenpiteet = useMemo(() => {
        const tkPhrases = dbPhrases.filter(
            (p) => p.grouping_key === 'tyokyky_toimenpide' || p.grouping_key === 'tyokyky_palveluohjaus'
        );
        return tkPhrases.filter((p) => isTyokykyPhraseActive(masterState, globalSignals, p.phrase_key));
    }, [dbPhrases, masterState, globalSignals]);

    useEffect(() => {
        if (globalSignals && elamaPhrases.length > 0) {
            const imuroidutTags = elamaPhrases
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
    }, [globalSignals, elamaPhrases]);

    // Synkronoidaan yksivalintainen liikkuminen puheeksi -kirjaus globaaleista signaaleista
    useEffect(() => {
        if (globalSignals && hyvinvointiPhrases.length > 0) {
            const found = hyvinvointiPhrases.find((p) => isSignalActive(globalSignals, p.phrase_key));
            const nextKey = found ? found.phrase_key : '';
            if (nextKey !== lastSyncedHyvinvointiRef.current) {
                lastSyncedHyvinvointiRef.current = nextKey;
                setActiveHyvinvointiKey(nextKey);
            }
        }
    }, [globalSignals, hyvinvointiPhrases]);

    useEffect(() => {
        const selectedPhrase = hyvinvointiPhrases.find((p) => p.phrase_key === activeHyvinvointiKey);
        updateData('hyvinvointiLiikkuminen', selectedPhrase ? [selectedPhrase.base_text] : []);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeHyvinvointiKey, hyvinvointiPhrases]);

    const tyokykyCoveredSoteKeys = useMemo(() => {
        const covered = new Set();
        SOTE_SUPPORT_OPTIONS.forEach((opt) => {
            if (opt.tyokykyAliases.some((alias) => isTyokykyPhraseActive(masterState, globalSignals, alias))) {
                covered.add(opt.key);
            }
        });
        return covered;
    }, [masterState, globalSignals]);

    useEffect(() => {
        const syncedSote = SOTE_SUPPORT_OPTIONS
            .filter((opt) => isSignalActive(globalSignals, opt.key) || tyokykyCoveredSoteKeys.has(opt.key))
            .map((opt) => opt.key);
        if (syncedSote.length > 0) {
            setActiveSoteKeys((prev) => {
                const merged = Array.from(new Set([...prev, ...syncedSote]));
                return merged.length === prev.length ? prev : merged;
            });
        }
    }, [globalSignals, tyokykyCoveredSoteKeys]);

    useEffect(() => {
        updateData('tyokykyKirjaus', includeTyokykyKirjaus ? tyokykyLopullinen : '');
        updateData('tyokykyLisatieto', includeTyokykyKirjaus ? tyokykyLisatieto : '');
        updateData(
            'tyokykyToimenpiteet',
            tyokykyToimenpiteet.map((p) => p.short_title || p.base_text).filter(Boolean)
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [includeTyokykyKirjaus, tyokykyLopullinen, tyokykyLisatieto, tyokykyToimenpiteet]);

    // Työjärjestelyhuomiot aktivoidaan 3. kappaleeseen vain työkyky- tai sote-tukitarpeen kanssa
    const showTyojarjestelyInBox3 = Boolean(
        Array.isArray(data.tyojarjestelyHuomiot) &&
        data.tyojarjestelyHuomiot.length > 0 &&
        (isTyokykyAlentunut || isTyokykySelvityksessa || isOmaArvioMatala || activeSoteKeys.length > 0)
    );

    useEffect(() => {
        updateData('includeTyojarjestelyInBox3', showTyojarjestelyInBox3);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showTyojarjestelyInBox3]);

    const kestoKk = Number(data.tyottomyydenKestoKk) || 0;
    const onPitkittynyt = Boolean(data.onPitkittynyt);

    const handlePitkittynytChange = (checked) => {
        updateData('onPitkittynyt', checked);
        if (actions?.setSignal) actions.setSignal('PITKA_TYOTTOMYYS', checked);
    };

    const asiakasIka = useMemo(() => {
        const sv =
            masterState.suunnitelman_perustiedot?.syntymavuosi?.muuttujat?.['[SYNTYMÄVUOSI]'] ||
            masterState.suunnitelman_perustiedot?.syntymavuosi?.muuttujat?.SYNTYMÄVUOSI;
        if (!sv) return null;
        const vuosi = parseInt(String(sv).replace(/\D/g, ''), 10);
        return vuosi ? new Date().getFullYear() - vuosi : null;
    }, [masterState.suunnitelman_perustiedot]);

    const basicContextSentences = useMemo(() => {
        const sentences = [];
        const hakeeKokoaikatyota = Object.keys(globalSignals).some(
            (k) => isSignalActive(globalSignals, k) && k.toLowerCase().includes('kokoaika')
        );
        const hakeeEtuutta = Object.keys(globalSignals).some(
            (k) =>
                isSignalActive(globalSignals, k) &&
                (k.toLowerCase().includes('työttömyysetuus') || k.toLowerCase().includes('hakee_etuut'))
        );

        const muutTuetSet = new Set();
        const ttAnswers = masterState.tyottomyysturva?.answers || {};
        dbPhrases
            .filter((p) => p.grouping_key === 'muut_tuet')
            .forEach((etuus) => {
                const signalKey = etuus.metadata?.signal_key;
                if (ttAnswers[etuus.phrase_key] === true || (signalKey && isSignalActive(globalSignals, signalKey))) {
                    const baseWord = (etuus.short_title || etuus.base_text || '').toLowerCase().trim();
                    if (baseWord) {
                        if (TUKI_SANAKIRJA[baseWord]) {
                            muutTuetSet.add(TUKI_SANAKIRJA[baseWord]);
                        } else {
                            let taivutettu = baseWord;
                            if (!taivutettu.endsWith('a') && !taivutettu.endsWith('ä')) {
                                taivutettu += /[äyö]/.test(taivutettu) ? 'ä' : 'a';
                            }
                            muutTuetSet.add(taivutettu);
                        }
                    }
                }
            });

        const muutTuet = Array.from(muutTuetSet);

        if (hakeeKokoaikatyota) {
            sentences.push('Asiakas hakee kokoaikatyötä.');
        }
        if (hakeeEtuutta && muutTuet.length > 0) {
            sentences.push(`Toimeentuloonsa asiakas hakee työttömyysetuutta ja saa lisäksi ${formatFinnishList(muutTuet)}.`);
        } else if (hakeeEtuutta) {
            sentences.push('Asiakas hakee työttömyysetuutta.');
        } else if (muutTuet.length > 0) {
            sentences.push(`Asiakas saa ${formatFinnishList(muutTuet)}.`);
        }

        if (asiakasIka && asiakasIka < 25) {
            sentences.push('Asiakas kuuluu ikänsä puolesta nuorisotakuun piiriin.');
        }

        return sentences;
    }, [globalSignals, asiakasIka, masterState.tyottomyysturva?.answers, dbPhrases]);

    const kuntouttavatPalvelut = useMemo(() => {
        const items = [];
        (masterState.services || []).forEach((s, idx) => {
            const candidate = {
                id: s.id || `rehab-srv-${idx}`,
                entity_key: 'asiantuntijapalvelu',
                nimi: s.title || s.nimi || '',
                tila: s.tila || 'Ohjattu',
                aika: [s.alku, s.loppu].filter(Boolean).join('–'),
                lisatieto: s.lisatieto || ''
            };
            if (candidate.nimi && isRehabOrSupportService(candidate)) {
                items.push(candidate);
            }
        });

        (masterState.sessionServices || []).forEach((srv, idx) => {
            const def = ENTITY_DEFINITIONS[srv.entity_key];
            const baseLabel = def ? def.label : (srv.data?.palvelutyyppi || srv.entity_key || '');
            const laajuus = [
                srv.data?.paivatViikossa ? `${srv.data.paivatViikossa} pv/vko` : '',
                srv.data?.tunnitPaivassa ? `${srv.data.tunnitPaivassa} h/pv` : ''
            ]
                .filter(Boolean)
                .join(', ');
            const candidate = {
                id: srv.id || `rehab-sess-${idx}`,
                entity_key: srv.entity_key,
                nimi: baseLabel,
                tila: srv.meta?.tila || (srv.meta?.isActiveRecord ? 'Käynnissä' : ''),
                aika: [srv.data?.alku, srv.data?.loppu].filter(Boolean).join('–'),
                lisatieto: laajuus || (srv.data?.tarkenne && srv.data.tarkenne.toLowerCase() !== baseLabel.toLowerCase() ? srv.data.tarkenne : '')
            };
            if (candidate.nimi && isRehabOrSupportService(candidate)) {
                items.push(candidate);
            }
        });

        return items;
    }, [masterState.services, masterState.sessionServices]);

    const valitutKuntoutusPalvelut = useMemo(
        () => kuntouttavatPalvelut.filter((p) => !excludedRehabIds.includes(p.id)),
        [kuntouttavatPalvelut, excludedRehabIds]
    );

    useEffect(() => {
        updateData('kuntouttavatPalvelut', valitutKuntoutusPalvelut);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [valitutKuntoutusPalvelut]);

    useEffect(() => {
        const soteLabels = SOTE_SUPPORT_OPTIONS
            .filter((opt) => activeSoteKeys.includes(opt.key))
            .map((opt) => opt.label);
        updateData('soteTarpeet', soteLabels);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeSoteKeys]);

    useEffect(() => {
        updateData('vireillaEtuudet', vireillaValitut.map((v) => v.short_title));
        updateData('hylatytEtuudet', hylattyValitut.map((h) => h.short_title));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [vireillaValitut, hylattyValitut]);

    const generatedBox3 = useMemo(() => {
        const parts = [];

        if (onPitkittynyt) {
            parts.push(
                kestoKk >= 12
                    ? `Asiakkaan työttömyys on pitkittynyt (${kestoKk} kk).`
                    : 'Asiakkaan työttömyys on pitkittynyt.'
            );
        }

        const hasDetailedTyokyky = Boolean(includeTyokykyKirjaus && tyokykyLopullinen);

        if (hasDetailedTyokyky) {
            parts.push(tyokykyLopullinen);
        } else {
            if (isTyokykyAlentunut && isOmaArvioMatala) {
                parts.push('Asiakkaalla on todettu osatyökykyisyys tai terveydellisiä rajoitteita, ja hän arvioi myös oman työkykynsä matalaksi.');
            } else if (isTyokykyAlentunut) {
                parts.push('Asiakkaalla on todettu osatyökykyisyys tai terveydellisiä rajoitteita.');
            } else if (isTyokykySelvityksessa) {
                parts.push('Asiakkaan työkyky on parhaillaan selvityksessä.');
            } else if (isOmaArvioMatala) {
                parts.push('Asiakas arvioi oman työkykynsä matalaksi.');
            }
        }

        // Liikkuminen puheeksi (yksivalintainen keskustelukirjaus vain 33 § -arvioon)
        const activeHyvinvointi = hyvinvointiPhrases.find((p) => p.phrase_key === activeHyvinvointiKey);
        if (activeHyvinvointi?.base_text) {
            parts.push(activeHyvinvointi.base_text);
        }

        // Työjärjestelyhuomiot vain työkyky- tai sote-tukitarpeen yhteydessä
        if (showTyojarjestelyInBox3) {
            parts.push(data.tyojarjestelyHuomiot.join(' '));
        }

        if (activeTags.length > 0) {
            parts.push(buildSentence(activeTags.map((t) => t.frag), 'Työllistymisen edellytyksiin vaikuttavat tällä hetkellä ', '.'));
        }

        SOTE_SUPPORT_OPTIONS.forEach((opt) => {
            if (!activeSoteKeys.includes(opt.key)) return;
            if (hasDetailedTyokyky && tyokykyCoveredSoteKeys.has(opt.key)) return;
            parts.push(opt.sentence);
        });

        vireillaValitut.forEach((item) => {
            if (item.base_text) parts.push(item.base_text);
        });

        hylattyValitut.forEach((item) => {
            if (item.base_text) parts.push(item.base_text);
        });

        if (valitutKuntoutusPalvelut.length > 0) {
            const kuvaukset = valitutKuntoutusPalvelut.map((p) => {
                const detail = [p.aika, p.lisatieto].filter(Boolean).join(', ');
                return detail ? `${p.nimi} (${detail})` : p.nimi;
            });
            parts.push(`Kuntouttavina tai tukevina palveluina on kirjattu: ${kuvaukset.join('; ')}.`);
        }

        if (includeBasicContext && basicContextSentences.length > 0) {
            parts.push(basicContextSentences.join(' '));
        }

        return parts.join(' ').trim();
    }, [
        onPitkittynyt,
        kestoKk,
        includeTyokykyKirjaus,
        tyokykyLopullinen,
        isTyokykyAlentunut,
        isTyokykySelvityksessa,
        isOmaArvioMatala,
        hyvinvointiPhrases,
        activeHyvinvointiKey,
        showTyojarjestelyInBox3,
        data.tyojarjestelyHuomiot,
        activeTags,
        buildSentence,
        activeSoteKeys,
        tyokykyCoveredSoteKeys,
        vireillaValitut,
        hylattyValitut,
        valitutKuntoutusPalvelut,
        includeBasicContext,
        basicContextSentences
    ]);

    useEffect(() => {
        if (data.autoText?.box3 !== generatedBox3) {
            updateAutoText('box3', generatedBox3);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [generatedBox3]);

    const toggleElamaTag = (phrase) => {
        const exists = activeTags.some((t) => t.id === phrase.phrase_key);
        const newTags = exists
            ? activeTags.filter((t) => t.id !== phrase.phrase_key)
            : [...activeTags, { id: phrase.phrase_key, frag: phrase.base_text }];
        setActiveTags(newTags);
        if (actions?.setSignal) actions.setSignal(phrase.phrase_key, !exists);
    };

    // Toisiaan poissulkeva valinta: korvaa edellisen ja sammuttaa muut ryhmän signaalit
    const selectHyvinvointi = (phraseKey) => {
        const nextKey = activeHyvinvointiKey === phraseKey ? '' : phraseKey;
        lastSyncedHyvinvointiRef.current = nextKey;
        setActiveHyvinvointiKey(nextKey);
        if (actions?.setSignal) {
            hyvinvointiPhrases.forEach((p) => {
                actions.setSignal(p.phrase_key, p.phrase_key === nextKey);
            });
        }
    };

    const toggleSoteOption = (key) => {
        const exists = activeSoteKeys.includes(key);
        const next = exists ? activeSoteKeys.filter((k) => k !== key) : [...activeSoteKeys, key];
        setActiveSoteKeys(next);
        if (actions?.setSignal) actions.setSignal(key, !exists);
    };

    const handleAddVireilla = (phraseKey) => {
        const found = vireillaOptions.find((p) => p.phrase_key === phraseKey);
        if (found && !vireillaValitut.some((v) => v.phrase_key === phraseKey)) {
            setVireillaValitut((prev) => [...prev, found]);
            if (actions?.setSignal) actions.setSignal(phraseKey, true);
        }
    };

    const handleRemoveVireilla = (phraseKey) => {
        setVireillaValitut((prev) => prev.filter((v) => v.phrase_key !== phraseKey));
        if (actions?.setSignal) actions.setSignal(phraseKey, false);
    };

    const handleAddHylatty = (phraseKey) => {
        const found = hylattyOptions.find((p) => p.phrase_key === phraseKey);
        if (found && !hylattyValitut.some((h) => h.phrase_key === phraseKey)) {
            setHylattyValitut((prev) => [...prev, found]);
            if (actions?.setSignal) actions.setSignal(phraseKey, true);
        }
    };

    const handleRemoveHylatty = (phraseKey) => {
        setHylattyValitut((prev) => prev.filter((h) => h.phrase_key !== phraseKey));
        if (actions?.setSignal) actions.setSignal(phraseKey, false);
    };

    const handleNotesChange = (e) => {
        const text = e.target.value;
        updateNotes('box3', text);
        setHaistetutSignaalit(sniffText(text, elamaPhrases));
    };

    const hasTyokykyModuleData =
        isTyokykyAlentunut ||
        isTyokykySelvityksessa ||
        isOmaArvioMatala ||
        Boolean(tyokykyLopullinen) ||
        tyokykyToimenpiteet.length > 0;

    return (
        <div className="panel-gray">
            <h3 className="subsection-title">3. Elämäntilanne, pitkittynyt työttömyys ja sote-/tukitarpeet</h3>

            {kestoKk >= 12 && (
                <AlertBox type="warning" customStyle={{ marginBottom: '1rem' }}>
                    <strong>Pitkäaikaistyöttömyys:</strong> Asiakkaan työttömyys on kestänyt {kestoKk} kk. Arvioi alta työttömän terveystarkastuksen, psykologiohjauksen tai monialaisen palvelutarpeen arvioinnin (TYM) tarve.
                </AlertBox>
            )}

            <div className="custom-checkbox-row" style={{ marginBottom: '1.25rem' }}>
                <Checkbox
                    label={`Asiakkaan työttömyys on pitkittynyt${kestoKk >= 12 ? ` (${kestoKk} kk)` : ''} (asettaa PITKA_TYOTTOMYYS -signaalin)`}
                    checked={onPitkittynyt}
                    onChange={handlePitkittynytChange}
                />
            </div>

            {/* TYÖKYKY-MODUULIN SYNKRONOINTI */}
            {hasTyokykyModuleData && (
                <div
                    className="card-inner-sm"
                    style={{
                        marginBottom: '1.25rem',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        padding: '0.85rem 1rem'
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: tyokykyLopullinen ? '0.6rem' : 0 }}>
                        <Activity size={16} className="text-primary" />
                        <strong style={{ fontSize: '0.85rem' }}>Työkyky-osiosta tuodut tiedot</strong>
                        {isTyokykyAlentunut && <Badge variant="warning">Alentunut työkyky</Badge>}
                        {isTyokykySelvityksessa && <Badge variant="warning">Työkyky selvityksessä</Badge>}
                        {isOmaArvioMatala && <Badge variant="info">Oma arvio matala (≤ 5/10)</Badge>}
                        {tyokykyToimenpiteet.map((tp) => (
                            <Badge key={tp.id} variant="secondary">✓ {tp.short_title}</Badge>
                        ))}
                    </div>

                    {tyokykyLopullinen && (
                        <>
                            <Checkbox
                                label="Sisällytä Työkyky-osion lopullinen kirjaus arvioon (korvaa yleisen työkykylauseen toiston välttämiseksi)"
                                checked={includeTyokykyKirjaus}
                                onChange={setIncludeTyokykyKirjaus}
                            />
                            {includeTyokykyKirjaus && (
                                <p style={{ fontSize: '0.82rem', color: '#475569', margin: '0.5rem 0 0 1.65rem', whiteSpace: 'pre-wrap' }}>
                                    {tyokykyLopullinen}
                                </p>
                            )}
                        </>
                    )}
                </div>
            )}

            {/* LIIKKUMINEN PUHEEKSI (yksivalintainen keskustelukirjaus vain 33 § -arvioon) */}
            {hyvinvointiPhrases.length > 0 && (
                <div style={{ marginBottom: '1.5rem' }}>
                    <label className="icon-label" style={{ marginBottom: '0.2rem' }}>
                        <Footprints size={16} className="text-primary" /> Liikkuminen puheeksi (keskustelukirjaus)
                    </label>
                    <span style={{ display: 'block', fontSize: '0.78rem', color: '#64748b', marginBottom: '0.5rem' }}>
                        Kirjataan vain 33 § -arvioon – ei ohjaa palveluun eikä siirry työnhakuprofiiliin.
                    </span>
                    <div className="chip-container" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {hyvinvointiPhrases.map((phrase) => {
                            const isActive = activeHyvinvointiKey === phrase.phrase_key;
                            const tagType = isActive
                                ? (phrase.signal_type === 'vahvuus' ? 'success' : 'info')
                                : 'primary';
                            return (
                                <div key={phrase.phrase_key} onClick={() => selectHyvinvointi(phrase.phrase_key)} style={{ cursor: 'pointer' }}>
                                    <Tag type={tagType}>
                                        {isActive ? '✓' : '+'} {phrase.short_title}
                                    </Tag>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* PASSIIVINEN TYÖJÄRJESTELYHUOMIO (näkyy vain kun tukitarve + järjestelyvalinta Laatikko 1:ssä) */}
            {showTyojarjestelyInBox3 && (
                <div
                    style={{
                        marginBottom: '1.25rem',
                        padding: '0.7rem 0.9rem',
                        backgroundColor: '#f8fafc',
                        border: '1px dashed #94a3b8',
                        borderRadius: '8px',
                        fontSize: '0.82rem',
                        color: '#334155',
                        display: 'flex',
                        gap: '0.5rem',
                        alignItems: 'flex-start'
                    }}
                >
                    <Info size={16} className="text-primary" style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div>
                        <strong style={{ display: 'block', marginBottom: '0.15rem' }}>
                            Työjärjestelyhuomiot mukana 3. kappaleessa (Laatikko 1 + tukitarve):
                        </strong>
                        <span>{data.tyojarjestelyHuomiot.join(' ')}</span>
                    </div>
                </div>
            )}

            {/* SOSIAALI-, TERVEYS- JA ASIANTUNTIJAPALVELUIDEN TARVE */}
            <div style={{ marginBottom: '1.5rem' }}>
                <label className="icon-label" style={{ marginBottom: '0.5rem' }}>
                    <Stethoscope size={16} /> Sosiaali-, terveys- ja asiantuntijapalveluiden tarve (kytkeytyy Suunnitelman Polku C:hen)
                </label>
                <div className="chip-container" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {SOTE_SUPPORT_OPTIONS.map((opt) => {
                        const isActive = activeSoteKeys.includes(opt.key);
                        const fromTyokyky = tyokykyCoveredSoteKeys.has(opt.key);
                        return (
                            <div key={opt.key} onClick={() => toggleSoteOption(opt.key)} style={{ cursor: 'pointer' }}>
                                <Tag type={isActive ? 'warning' : 'primary'}>
                                    {isActive ? '✓' : '+'} {opt.label}{fromTyokyky ? ' (Työkyky-osiosta)' : ''}
                                </Tag>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* VIREILLÄ OLEVAT JA HYLÄTYT ETUUSPÄÄTÖKSET */}
            <div className="grid-cols-2" style={{ marginBottom: '1.25rem', gap: '1rem' }}>
                <div>
                    <label className="icon-label"><Activity size={16} /> Vireillä olevat hakemukset</label>
                    <select
                        className="modern-select"
                        value=""
                        onChange={(e) => {
                            if (e.target.value) handleAddVireilla(e.target.value);
                        }}
                    >
                        <option value="">Valitse vireillä oleva...</option>
                        {vireillaOptions.map((p) => (
                            <option key={p.id} value={p.phrase_key}>{p.short_title}</option>
                        ))}
                    </select>
                    {vireillaValitut.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.5rem' }}>
                            {vireillaValitut.map((item) => (
                                <Tag key={item.phrase_key} type="primary" onRemove={() => handleRemoveVireilla(item.phrase_key)}>
                                    {item.short_title}
                                </Tag>
                            ))}
                        </div>
                    )}
                </div>

                <div>
                    <label className="icon-label"><HeartPulse size={16} /> Hylätyt päätökset</label>
                    <select
                        className="modern-select"
                        value=""
                        onChange={(e) => {
                            if (e.target.value) handleAddHylatty(e.target.value);
                        }}
                    >
                        <option value="">Valitse hylätty päätös...</option>
                        {hylattyOptions.map((p) => (
                            <option key={p.id} value={p.phrase_key}>{p.short_title}</option>
                        ))}
                    </select>
                    {hylattyValitut.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.5rem' }}>
                            {hylattyValitut.map((item) => (
                                <Tag key={item.phrase_key} type="warning" onRemove={() => handleRemoveHylatty(item.phrase_key)}>
                                    {item.short_title}
                                </Tag>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* KUNTOUTTAVAT PALVELUJAKSOT */}
            {kuntouttavatPalvelut.length > 0 && (
                <div
                    className="card-inner-sm"
                    style={{
                        marginBottom: '1.25rem',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        padding: '0.85rem 1rem'
                    }}
                >
                    <strong style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                        Kuntouttavat ja tukevat palvelut (valitse arvioon)
                    </strong>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        {kuntouttavatPalvelut.map((srv) => {
                            const included = !excludedRehabIds.includes(srv.id);
                            const detail = [srv.aika, srv.lisatieto].filter(Boolean).join(' • ');
                            return (
                                <div
                                    key={srv.id}
                                    style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: '0.75rem',
                                        backgroundColor: '#fff',
                                        padding: '0.45rem 0.75rem',
                                        borderRadius: '6px',
                                        border: '1px solid #e2e8f0'
                                    }}
                                >
                                    <Checkbox
                                        label={`${srv.nimi}${detail ? ` (${detail})` : ''}`}
                                        checked={included}
                                        onChange={(checked) =>
                                            setExcludedRehabIds((prev) =>
                                                checked ? prev.filter((id) => id !== srv.id) : [...prev, srv.id]
                                            )
                                        }
                                    />
                                    {srv.tila && <Badge variant="secondary">{srv.tila}</Badge>}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* PERUSTILANNE JA ETUUDET */}
            {basicContextSentences.length > 0 && (
                <div style={{ marginBottom: '1.25rem', padding: '0.75rem 1rem', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1' }}>
                    <Checkbox
                        label={`Sisällytä perustilanne ja etuudet: ${basicContextSentences.join(' ')}`}
                        checked={includeBasicContext}
                        onChange={setIncludeBasicContext}
                    />
                </div>
            )}

            {/* ARJEN KONTEKSTI */}
            <label className="stat-label">Arjen konteksti ja elämäntilanteen tekijät</label>
            <div className="chip-container" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                {elamaPhrases.map((phrase) => {
                    const isActive = activeTags.some((t) => t.id === phrase.phrase_key);
                    const isSniffed = !isActive && haistetutSignaalit.includes(phrase.phrase_key);
                    return (
                        <div key={phrase.phrase_key} onClick={() => toggleElamaTag(phrase)} style={{ cursor: 'pointer' }}>
                            <Tag
                                type={isActive ? 'success' : 'primary'}
                                customStyle={isSniffed ? { boxShadow: '0 0 0 3px rgba(255,176,32,0.4)' } : {}}
                            >
                                {isActive ? '✓' : '+'} {phrase.short_title}
                            </Tag>
                        </div>
                    );
                })}
            </div>

            {generatedBox3 && (
                <div style={{ marginBottom: '0.9rem', padding: '0.75rem 0.9rem', backgroundColor: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '0.85rem', color: '#334155', lineHeight: '1.5' }}>
                    <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b', marginBottom: '0.25rem' }}>
                        Valinnoista muodostuva pohja
                    </span>
                    {generatedBox3}
                </div>
            )}

            <label className="icon-label"><FileText size={16} /> Omat lisätarkennukset elämäntilanteesta ja toimintakyvystä</label>
            <textarea
                className="modern-input"
                value={data.notes?.box3 || ''}
                onChange={handleNotesChange}
                placeholder="Kirjoita tarvittaessa vapaita tarkennuksia arjen tilanteesta, toimintakyvystä tai etuuksista..."
                rows={3}
            />
        </div>
    );
};

export default ElamantilannePaneeli;