// --- src/components/sections/Tyotilanne/PalveluSalkku.jsx ---
import React, { useState, useEffect } from 'react';
import { Briefcase, Calendar, Plus, Save, Trash2, Clock, History, CheckCircle, FileText, Hash } from 'lucide-react';
import { ENTITY_DEFINITIONS } from '../../../data/entityDefinitions';

import Card from '../../common/Card';
import SmartInput from '../../common/SmartInput';
import Button from '../../common/Button';
import Badge from '../../common/Badge';
import NeutralAlert from '../../common/NeutralAlert';
import SmartTextPreview from '../../common/SmartTextPreview';
import Accordion from '../../common/Accordion';

const FIELD_PLACEHOLDERS = {
    alku: 'Alkamispäivä (pp.kk.vvvv)',
    loppu: 'Päättymispäivä (pp.kk.vvvv)',
    jarjestaja: 'Järjestäjä / toimintayksikkö (vapaaehtoinen)',
    tyonantaja: 'Työnantaja (vapaaehtoinen)',
    koulutus: 'Koulutuksen nimi (vapaaehtoinen)',
    oppilaitos: 'Oppilaitos (vapaaehtoinen)',
    tutkinto: 'Tutkinto (vapaaehtoinen)',
    paivatViikossa: 'Päivää viikossa (vapaaehtoinen)',
    tunnitPaivassa: 'Tuntia päivässä (vapaaehtoinen)',
    lisatieto: 'Lisätieto (vapaaehtoinen)'
};

const parseSafeDate = (dateStr) => {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const trimmed = dateStr.trim();
    if (!trimmed) return null;

    // PP.KK.VVVV
    const fiMatch = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (fiMatch) {
        const d = new Date(Number(fiMatch[3]), Number(fiMatch[2]) - 1, Number(fiMatch[1]));
        return Number.isNaN(d.getTime()) ? null : d;
    }

    // KK/VVVV
    const myMatch = trimmed.match(/^(\d{1,2})\/(\d{4})$/);
    if (myMatch) {
        const d = new Date(Number(myMatch[2]), Number(myMatch[1]) - 1, 1);
        return Number.isNaN(d.getTime()) ? null : d;
    }

    // VVVV-KK-PP (ISO)
    const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
        const d = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
        return Number.isNaN(d.getTime()) ? null : d;
    }

    // Pelkkä vuosi VVVV
    if (/^\d{4}$/.test(trimmed)) {
        return new Date(Number(trimmed), 0, 1);
    }

    return null;
};

const PalveluSalkku = ({ 
    sessionServices = [], 
    onAddService, 
    onRemoveService, 
    generatedText = "", 
    onUpdateText, 
    analyticsData = {} 
}) => {
    const defaultEntityKey = ENTITY_DEFINITIONS.kuntouttava_tyotoiminta
        ? 'kuntouttava_tyotoiminta'
        : (Object.keys(ENTITY_DEFINITIONS).find((k) => ENTITY_DEFINITIONS[k]?.category === 'palvelu') || 'tyokokeilu');

    // Valitun palvelun tyyppi
    const [activeEntityKey, setActiveEntityKey] = useState(defaultEntityKey);
    // Dynaaminen data-objekti (täyttyy ENTITY_DEFINITIONS fields-määrittelyn mukaan)
    const [formData, setFormData] = useState({});
    const [pasteArea, setPasteArea] = useState('');
    const [usedQuickPaste, setUsedQuickPaste] = useState(false);

    // Nollataan lomake aina kun palvelun tyyppi vaihtuu
    useEffect(() => {
        setFormData({});
        setPasteArea('');
        setUsedQuickPaste(false);
    }, [activeEntityKey]);

    // --- 1. APUFUNKTIOT ---
    const handlePasteChange = (val) => {
        setPasteArea(val);
        const match = val.match(/(\d{1,2}\.\d{1,2}\.\d{4})\s*[-–—]\s*(\d{1,2}\.\d{1,2}\.\d{4})/);
        if (match) {
            setFormData((prev) => ({ ...prev, alku: match[1], loppu: match[2] }));
            setUsedQuickPaste(true);
            setPasteArea('');
        }
    };

    const handleSave = () => {
        const alku = (formData.alku || '').trim();
        const loppu = (formData.loppu || '').trim();

        // Alku ja loppu ovat pakolliset tallennuksessa
        if (!alku || !loppu) return;

        const cleanedData = Object.entries(formData).reduce((acc, [key, value]) => {
            if (typeof value === 'string') {
                const trimmed = value.trim();
                if (trimmed) acc[key] = trimmed;
            } else if (value !== undefined && value !== null && value !== '') {
                acc[key] = value;
            }
            return acc;
        }, {});

        const def = ENTITY_DEFINITIONS[activeEntityKey];

        onAddService({
            id: window.crypto.randomUUID(),
            entity_key: activeEntityKey,
            category: def?.category || 'palvelu',
            data: cleanedData,
            meta: {
                source: usedQuickPaste ? 'pikasyotto' : 'manual',
                timestamp: new Date().toISOString()
            }
        });

        setFormData({});
        setPasteArea('');
        setUsedQuickPaste(false);
    };

    const getStatusInfo = (alku, loppu, meta = {}) => {
        const now = new Date();
        now.setHours(0, 0, 0, 0);

        const s = parseSafeDate(alku);
        const e = parseSafeDate(loppu);

        if (e && e < now) return { label: 'Päättynyt', variant: 'muted', icon: History };
        if (s && e && s <= now && e >= now) return { label: 'Käynnissä', variant: 'success', icon: CheckCircle };
        if (s && !e && s <= now) return { label: 'Käynnissä', variant: 'success', icon: CheckCircle };
        if (s && s > now) return { label: 'Tuleva', variant: 'primary', icon: Clock };

        // Varaventtiili, jos päivämääriä ei pystytty tulkitsemaan (esim. puutteellinen URA-tieto)
        if (meta?.isActiveRecord) return { label: 'Käynnissä', variant: 'success', icon: CheckCircle };
        if (meta?.tila) {
            const tilaLower = meta.tila.toLowerCase();
            if (tilaLower.includes('päätt')) return { label: 'Päättynyt', variant: 'muted', icon: History };
            if (tilaLower.includes('aloit') || tilaLower.includes('käyn')) return { label: 'Käynnissä', variant: 'success', icon: CheckCircle };
        }

        return { label: 'Ajankohta avoin', variant: 'muted', icon: Clock };
    };

    // Apufunktio palvelun lisätietojen tiivistämiseen ilman duplikaatteja
    const getServiceDetails = (srv) => {
        const data = srv?.data || {};
        const def = ENTITY_DEFINITIONS[srv?.entity_key];
        const titleLower = (def?.label || data.palvelutyyppi || '').toLowerCase();

        const parts = [];
        const dateSpan = [data.alku, data.loppu].filter(Boolean).join(' – ');
        if (dateSpan) parts.push(dateSpan);

        // Kerätään järjestäjä/kohde/nimi ilman että sama teksti toistuu
        const targetCandidates = [
            data.tyonantaja,
            data.jarjestaja,
            data.koulutus,
            data.oppilaitos,
            data.tutkinto,
            data.nimi,
            data.tarkenne
        ].filter((val) => typeof val === 'string' && val.trim().length > 0);

        const seenTargets = new Set([titleLower]);
        targetCandidates.forEach((candidate) => {
            const clean = candidate.trim();
            const lower = clean.toLowerCase();
            if (!seenTargets.has(lower)) {
                seenTargets.add(lower);
                parts.push(clean);
            }
        });

        if (data.paivatViikossa) parts.push(`${data.paivatViikossa} pv/vko`);
        if (data.tunnitPaivassa) parts.push(`${data.tunnitPaivassa} h/pv`);

        return parts.join(' • ');
    };

    // Apufunktio uuden historia_vuodet-rakenteen ja vanhemman historia_kpl-rakenteen näyttämiseen
    const getHistoryDisplay = (serviceKey) => {
        const yearData = analyticsData?.historia_vuodet?.[serviceKey];
        if (yearData && Object.keys(yearData).length > 0) {
            const total = Object.values(yearData).reduce((sum, count) => sum + count, 0);
            const years = Object.keys(yearData).sort().join(', ');
            return `${total} kpl (${years})`;
        }

        const countFallback = analyticsData?.historia_kpl?.[serviceKey];
        if (typeof countFallback === 'number' && countFallback > 0) {
            return `${countFallback} kpl`;
        }

        return '0';
    };

    // Hae aktiivisen palvelun kenttävaatimukset
    const activeDef = ENTITY_DEFINITIONS[activeEntityKey];
    const availableFields = activeDef?.fields || {};
    const safeServices = Array.isArray(sessionServices) ? sessionServices : [];
    const canSave = Boolean((formData.alku || '').trim() && (formData.loppu || '').trim());

    return (
        <div className="flex-col-gap">
            
            {/* --- LISÄYSLOMAKE --- */}
            <Card title="Lisää palvelujakso" icon={Plus} variant="default">
                <NeutralAlert className="mb-4 text-sm">
                    Käytä pikasyöttöä päivämäärien liittämiseen tai täytä tiedot käsin. Vain päivämäärät ovat pakollisia.
                </NeutralAlert>

                <div className="grid-cols-2-tight mb-4">
                    {/* PALVELUN VALINTA */}
                    <select 
                        className="modern-select text-sm-dense"
                        value={activeEntityKey}
                        onChange={(e) => setActiveEntityKey(e.target.value)}
                    >
                        {Object.entries(ENTITY_DEFINITIONS)
                            .filter(([_, def]) => def.category === 'palvelu')
                            .map(([key, def]) => (
                                <option key={key} value={key}>{def.label}</option>
                            ))}
                    </select>

                    <SmartInput 
                        placeholder="Liitä pvm-väli tähän (Pikasyöttö)" 
                        value={pasteArea} 
                        onChange={(e) => handlePasteChange(e.target.value)}
                        icon={Briefcase}
                    />
                </div>

                {/* DYNAAMISET SYÖTTÖKENTÄT */}
                <div className="grid-cols-2-tight mb-4">
                    {Object.entries(availableFields).map(([fieldKey, fieldType]) => {
                        let icon = FileText;
                        if (fieldType === 'date') icon = Calendar;
                        else if (fieldType === 'number') icon = Hash;

                        const placeholder = FIELD_PLACEHOLDERS[fieldKey] || fieldKey;

                        return (
                            <SmartInput 
                                key={fieldKey}
                                type={fieldType === 'date' ? 'text' : fieldType}
                                placeholder={placeholder}
                                value={formData[fieldKey] || ''} 
                                onChange={(e) => setFormData((prev) => ({ ...prev, [fieldKey]: e.target.value }))}
                                icon={icon}
                            />
                        );
                    })}
                </div>

                <Button onClick={handleSave} className="w-full mt-2" disabled={!canSave}>
                    <Save size={16} className="mr-2" /> Tallenna jakso salkkuun
                </Button>
            </Card>

            {/* --- LISTAUS TALLENNETUISTA (AIKAJANA / SALKKU) --- */}
            {safeServices.length > 0 && (
                <Card title="Asiakkaan palvelusalkku" icon={Briefcase} variant="default">
                    <div className="flex-col-gap">
                        {safeServices.map((srv) => {
                            const data = srv?.data || {};
                            const def = ENTITY_DEFINITIONS[srv.entity_key];
                            const title = def?.label || data.palvelutyyppi || srv.entity_key || 'Palvelu';
                            const status = getStatusInfo(data.alku, data.loppu, srv.meta);
                            const StatusIcon = status.icon;
                            const details = getServiceDetails(srv);

                            return (
                                <div key={srv.id} className="card-inner-sm" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
                                    <div>
                                        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.25rem' }}>
                                            <span className="text-md fw-semibold">{title}</span>
                                            <Badge variant={status.variant} icon={StatusIcon}>
                                                {status.label}
                                            </Badge>
                                        </div>
                                        {details && (
                                            <div className="text-sm text-secondary">
                                                {details}
                                            </div>
                                        )}
                                    </div>
                                    <button 
                                        type="button"
                                        onClick={() => onRemoveService(srv.id)} 
                                        className="btn-icon text-danger"
                                        title="Poista"
                                    >
                                        <Trash2 size={18} />
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                </Card>
            )}

            {/* --- TEKSTIN ESIKATSELU JA VIENTI --- */}
            {generatedText && (
                <Accordion title="Lausuntotekstin esikatselu" defaultOpen={true}>
                    <SmartTextPreview text={generatedText} />
                    <Button onClick={() => onUpdateText(generatedText)} className="mt-4">
                        Vie teksti lausuntoon
                    </Button>
                </Accordion>
            )}

            {/* --- ANALYTIIKAN LÄPINÄKYVYYS --- */}
            <div className="p-3 mt-4" style={{ backgroundColor: 'var(--color-bg-secondary)', borderRadius: '8px', border: '1px dashed var(--color-border)' }}>
                <h4 className="text-xs-dense fw-bold text-slate-700 text-uppercase mb-2" style={{ letterSpacing: '0.05em' }}>
                    Sentinel Analytiikka (Live)
                </h4>
                <div className="text-xxs font-mono text-slate-500 lh-tight grid-cols-2-tight">
                    <div>
                        <strong>Päästatus:</strong> {analyticsData.paastatus || '-'}<br/>
                        <strong>Käynnissä:</strong> {analyticsData.aktiiviset_kpl || 0} kpl<br/>
                        <strong>Tulevat:</strong> {analyticsData.tulevat_kpl || 0} kpl
                    </div>
                    <div>
                        <strong>Historia:</strong><br/>
                        - Työkokeilut: {getHistoryDisplay('tyokokeilu')}<br/>
                        - Palkkatuet: {getHistoryDisplay('palkkatuki')}<br/>
                        - Työvoimakoulutus: {getHistoryDisplay('tyovoimakoulutus')}<br/>
                        - Kuntouttava: {getHistoryDisplay('kuntouttava_tyotoiminta')}
                    </div>
                </div>
            </div>

        </div>
    );
};

export default PalveluSalkku;