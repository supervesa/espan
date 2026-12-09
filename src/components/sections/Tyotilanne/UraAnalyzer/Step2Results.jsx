// --- src/components/sections/Tyotilanne/UraAnalyzer/Step2Results.jsx ---
import React, { useState } from 'react';
import {
    Briefcase, GraduationCap, CalendarClock, Tag as TagIcon,
    Sparkles, Loader2, Lightbulb, Trash2, Plus, Server,
    Building, Globe, Calendar, ExternalLink, FileText,
    Copy, CheckCircle, PlusCircle, ChevronDown, ChevronUp, Search
} from 'lucide-react';
import Tag from '../../../common/Tag';
import AlertBox from '../../../common/AlertBox';
import { ENTITY_DEFINITIONS } from '../../../../data/entityDefinitions';

const URA_STORY_ENDPOINT = 'https://nsg.asuscomm.com/python/ura-story';
const DESC_PREVIEW_LIMIT = 190;

// ==========================================
// NIGHTFRIGHT-SALAUS (Yhteensopiva Python API:n kanssa)
// ==========================================
const base64ToArrayBuffer = (base64) => {
    const binaryString = window.atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
};

const arrayBufferToBase64 = (buffer) => {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
};

const encryptPayloadNightfright = async (payloadObj, publicKeyPem) => {
    const data = new TextEncoder().encode(JSON.stringify(payloadObj));
    const aesKey = await window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encryptedData = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, data);
    const exportedAesKey = await window.crypto.subtle.exportKey('raw', aesKey);

    const pemContents = publicKeyPem
        .replace('-----BEGIN PUBLIC KEY-----', '')
        .replace('-----END PUBLIC KEY-----', '')
        .replace(/[\r\n\s]/g, '');

    const rsaPubKey = await window.crypto.subtle.importKey(
        'spki',
        base64ToArrayBuffer(pemContents),
        { name: 'RSA-OAEP', hash: 'SHA-256' },
        true,
        ['encrypt']
    );
    const encryptedAesKey = await window.crypto.subtle.encrypt({ name: 'RSA-OAEP' }, rsaPubKey, exportedAesKey);

    return {
        nf_key: arrayBufferToBase64(encryptedAesKey),
        nf_iv: arrayBufferToBase64(iv),
        nf_data: arrayBufferToBase64(encryptedData)
    };
};

const muotoilePvm = (dateString) => {
    if (!dateString) return null;
    const parts = String(dateString).split('T')[0].split('-');
    if (parts.length !== 3) return dateString;
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
};

const buildNormalizedFilters = (signalsObj = {}) => {
    const cleaned = {};
    Object.entries(signalsObj || {}).forEach(([key, value]) => {
        if (!value) return;
        if (key.match(/^[0-9a-f]{8}-[0-9a-f]{4}-/i)) return;
        if (key.startsWith('postinro_') || key.startsWith('kunta_') || key.startsWith('nayta_')) return;

        if (typeof value === 'object') {
            cleaned[key] = value;
        } else if (value === true) {
            cleaned[key] = { isMuted: false };
        }
    });
    return cleaned;
};

const isServiceCompleted = (srv) => {
    const tila = (srv?.meta?.tila || '').toLowerCase();
    if (tila.includes('päätt')) return true;
    if (srv?.meta?.isActiveRecord === true) return false;

    const loppu = srv?.data?.loppu;
    if (typeof loppu === 'string') {
        const match = loppu.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
        if (match) {
            const now = new Date();
            now.setHours(0, 0, 0, 0);
            const endDate = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
            return endDate < now;
        }
    }
    return false;
};

const Step2Results = ({
    state,
    aiResult, setAiResult,
    finescoSector, setFinescoSector,
    escoProfession, setEscoProfession,
    tilaTyoton, aktiivisetPalvelut, setAktiivisetPalvelut,
    activeTriggers, setActiveTriggers,
    selectedRecommendedIds = [], setSelectedRecommendedIds
}) => {
    const [isFetching, setIsFetching] = useState(false);
    const [storyError, setStoryError] = useState(null);
    const [storyWarning, setStoryWarning] = useState(null);
    const [hasSearched, setHasSearched] = useState(false);
    const [expandedDescIds, setExpandedDescIds] = useState({});
    const [manualEsco, setManualEsco] = useState('');
    const [copiedId, setCopiedId] = useState(null);

    const {
        tyohistoria,
        suoritetut_koulutukset,
        vaihtoehtoiset_ammatit,
        koulutusehdotukset,
        suositellut_palvelut
    } = aiResult;

    // VAIHE 2: MAC MINI API (bge-m3 hybridihaku; tukee myöhemmin myös LLM-kytkintä)
    const handleFetchRecommendations = async () => {
        setIsFetching(true);
        setStoryError(null);
        setStoryWarning(null);
        try {
            const publicKeyPem = import.meta.env.VITE_PUBLIC_RSA_KEY;
            const apiKey = import.meta.env.VITE_PYTHON_API_KEY;

            if (!publicKeyPem) throw new Error('Julkinen RSA-avain puuttuu (VITE_PUBLIC_RSA_KEY).');
            if (!apiKey) throw new Error('Python API -avain puuttuu (VITE_PYTHON_API_KEY).');

            const cleanPayload = {
                tyopaikat: tyohistoria || '',
                esco_pääammatti: escoProfession || '',
                koulutukset: suoritetut_koulutukset || [],
                palvelut: aktiivisetPalvelut || [],
                huomiot: activeTriggers || [],
                filters: buildNormalizedFilters(state?.signals),
                language_level: (state?.['custom-kielitaso_suomi'] || state?.['custom-kielitaso'] || '').trim(),
                match_count: 6,
                threshold: 0.42
            };

            const encryptedPayload = await encryptPayloadNightfright(cleanPayload, publicKeyPem);

            const response = await fetch(URA_STORY_ENDPOINT, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-api-key': apiKey
                },
                body: JSON.stringify(encryptedPayload)
            });

            if (!response.ok) {
                let detail = `Palvelinvirhe (${response.status})`;
                try {
                    const errJson = await response.json();
                    if (errJson?.detail) detail = errJson.detail;
                } catch {
                    // Käytetään statuskoodia
                }
                throw new Error(detail);
            }

            const data = await response.json();
            setHasSearched(true);

            if (data.warning) {
                setStoryWarning(data.warning);
            }

            setAiResult((prev) => ({
                ...prev,
                // Päivitetään työhistoria vain jos palvelin ajoi LLM-muotoilun
                tyohistoria: data.mode === 'llm_and_hybrid' && data.tyohistoria ? data.tyohistoria : prev.tyohistoria,
                vaihtoehtoiset_ammatit: data.vaihtoehtoiset_ammatit || prev.vaihtoehtoiset_ammatit || [],
                koulutusehdotukset: data.koulutusehdotukset || prev.koulutusehdotukset || [],
                suositellut_palvelut: data.suositellut_palvelut || []
            }));
        } catch (e) {
            setStoryError(e.message || 'Yhteys Mac Minin palveluhakuun epäonnistui.');
        } finally {
            setIsFetching(false);
        }
    };

    const handleRemoveService = (idxToRemove) => {
        if (typeof setAktiivisetPalvelut === 'function') {
            setAktiivisetPalvelut((prev) => prev.filter((_, i) => i !== idxToRemove));
        }
    };

    const handleApplyManualEsco = () => {
        const trimmed = manualEsco.trim();
        if (!trimmed) return;
        setEscoProfession(trimmed);
        setManualEsco('');
    };

    const handleToggleRecommended = (serviceId) => {
        if (typeof setSelectedRecommendedIds !== 'function') return;
        setSelectedRecommendedIds((prev) =>
            prev.includes(serviceId)
                ? prev.filter((id) => id !== serviceId)
                : [...prev, serviceId]
        );
    };

    const handleToggleDescription = (serviceId) => {
        setExpandedDescIds((prev) => ({ ...prev, [serviceId]: !prev[serviceId] }));
    };

    const handleCopyPlanText = (text, id) => {
        if (!text) return;
        navigator.clipboard.writeText(text);
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 2500);
    };

    return (
        <div className="grid-cols-2-tight">
            {/* VAIHE 2 - TYÖHISTORIA JA PALVELUSUOSITUKSET (MAC MINI / BGE-M3) */}
            <div className="panel-ai-work" style={{ borderLeft: '4px solid var(--color-ai)', backgroundColor: '#faf5ff', gridColumn: 'span 2' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                    <label className="icon-label text-ai" style={{ margin: 0 }}>
                        <Server size={16} /> 2. Työhistoria & sopivat palvelut (Mac Mini / bge-m3)
                    </label>
                    <button
                        type="button"
                        className="btn btn--secondary"
                        onClick={handleFetchRecommendations}
                        disabled={isFetching}
                        style={{
                            fontSize: '0.78rem',
                            padding: '0.3rem 0.85rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            color: 'var(--color-ai)',
                            borderColor: 'var(--color-ai-border)',
                            backgroundColor: '#fff'
                        }}
                    >
                        {isFetching
                            ? <><Loader2 size={14} className="animate-spin" /> Haetaan palveluita...</>
                            : <><Search size={14} /> Hae sopivat palvelut ja koulutukset</>}
                    </button>
                </div>

                <p className="text-xs text-secondary mb-3">
                    Lähettää yllä olevan anonymisoidun työ-, koulutus- ja tavoiteammattiprofiilin Nightfright-salattuna Mac Minin hybridihakuun (bge-m3). Mitään tietoja ei tallenneta tietokantaan.
                </p>

                {storyError && (
                    <AlertBox type="danger" customStyle={{ padding: '0.5rem', marginBottom: '0.5rem' }}>
                        {storyError}
                    </AlertBox>
                )}

                {storyWarning && (
                    <AlertBox type="warning" customStyle={{ padding: '0.5rem', marginBottom: '0.5rem' }}>
                        {storyWarning}
                    </AlertBox>
                )}

                <textarea
                    className="form-input"
                    rows="8"
                    value={tyohistoria || ''}
                    onChange={(e) => setAiResult((prev) => ({ ...prev, tyohistoria: e.target.value }))}
                    placeholder="Voit muokata purettua työhistoriaa ennen palveluhakua tai siirtoa suunnitelmaan."
                />
            </div>

            {/* SUOSITELLUT PALVELUT JA KOULUTUKSET KATALOGISTA */}
            {hasSearched && (!Array.isArray(suositellut_palvelut) || suositellut_palvelut.length === 0) && !storyError && (
                <div className="card-inner-sm" style={{ gridColumn: 'span 2', backgroundColor: '#f8fafc', borderLeft: '4px solid #94a3b8' }}>
                    <p style={{ margin: 0, fontSize: '0.85rem', color: '#475569' }}>
                        Nykyisillä profiilitiedoilla ei löytynyt kynnysarvon ylittäviä palveluita tai koulutuksia. Kokeile lisätä <strong>Tavoiteammatti (ESCO)</strong> ja hae uudelleen.
                    </p>
                </div>
            )}

            {Array.isArray(suositellut_palvelut) && suositellut_palvelut.length > 0 && (
                <div
                    className="card-inner-sm"
                    style={{
                        gridColumn: 'span 2',
                        borderLeft: '4px solid var(--color-primary)',
                        backgroundColor: '#f8fafc'
                    }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <label className="icon-label text-primary" style={{ margin: 0 }}>
                            <Sparkles size={16} /> Suositellut palvelut ja koulutukset katalogista ({suositellut_palvelut.length})
                        </label>
                        {selectedRecommendedIds.length > 0 && (
                            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#166534', backgroundColor: '#dcfce7', padding: '2px 8px', borderRadius: '12px' }}>
                                {selectedRecommendedIds.length} valittu suunnitelmaan
                            </span>
                        )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        {suositellut_palvelut.map((palvelu) => {
                            const isPM = palvelu.source_table === 'palvelumanuaali';
                            const isSelected = selectedRecommendedIds.includes(palvelu.id);
                            const fullDesc = (palvelu.description || '').trim();
                            const isLongDesc = fullDesc.length > DESC_PREVIEW_LIMIT;
                            const isExpanded = Boolean(expandedDescIds[palvelu.id]);
                            const shownDesc = isLongDesc && !isExpanded
                                ? `${fullDesc.slice(0, DESC_PREVIEW_LIMIT).trim()}…`
                                : fullDesc;

                            return (
                                <div
                                    key={palvelu.id}
                                    style={{
                                        backgroundColor: isSelected ? '#f0fdf4' : '#fff',
                                        border: isSelected ? '1px solid #86efac' : '1px solid #e2e8f0',
                                        borderRadius: '8px',
                                        padding: '0.85rem 1rem',
                                        fontSize: '0.85rem'
                                    }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', marginBottom: '0.4rem' }}>
                                        <div>
                                            <span
                                                style={{
                                                    display: 'inline-block',
                                                    fontSize: '0.7rem',
                                                    fontWeight: 600,
                                                    padding: '1px 6px',
                                                    borderRadius: '4px',
                                                    marginBottom: '0.25rem',
                                                    backgroundColor: isPM ? '#e0f2fe' : '#fef3c7',
                                                    color: isPM ? '#0369a1' : '#92400e'
                                                }}
                                            >
                                                {isPM ? 'Palvelumanuaali' : 'TV-Koulutus / Palvelu'}
                                            </span>
                                            <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.95rem' }}>
                                                {palvelu.title}
                                            </div>
                                        </div>

                                        {typeof palvelu.similarity === 'number' && (
                                            <span style={{ fontSize: '0.75rem', fontWeight: 600, backgroundColor: palvelu.similarity > 0.75 ? '#dcfce7' : '#eff6ff', color: palvelu.similarity > 0.75 ? '#166534' : '#1d4ed8', padding: '2px 8px', borderRadius: '12px', whiteSpace: 'nowrap' }}>
                                                {Math.round(palvelu.similarity * 100)}% osuma
                                            </span>
                                        )}
                                    </div>

                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.55rem', fontSize: '0.76rem', color: '#475569' }}>
                                        {palvelu.provider && (
                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#f1f5f9', padding: '2px 7px', borderRadius: '4px' }}>
                                                <Building size={12} /> {palvelu.provider}
                                            </span>
                                        )}
                                        {palvelu.language_req && (
                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#fef3c7', color: '#92400e', padding: '2px 7px', borderRadius: '4px' }}>
                                                <Globe size={12} /> Väh. {palvelu.language_req}
                                            </span>
                                        )}
                                        {palvelu.enrollment_deadline && (
                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#fee2e2', color: '#991b1b', padding: '2px 7px', borderRadius: '4px' }}>
                                                <Calendar size={12} /> Haku päättyy: {muotoilePvm(palvelu.enrollment_deadline)}
                                            </span>
                                        )}
                                        {palvelu.start_date && (
                                            <span style={{ backgroundColor: '#f1f5f9', padding: '2px 7px', borderRadius: '4px' }}>
                                                Alkaa: {palvelu.start_date}
                                            </span>
                                        )}
                                        {palvelu.ura_number && (
                                            <span style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', padding: '1px 6px', borderRadius: '4px' }}>
                                                URA: {palvelu.ura_number}
                                            </span>
                                        )}
                                    </div>

                                    {palvelu.perustelu && (
                                        <p style={{ margin: '0.25rem 0 0.5rem 0', color: '#1e293b', fontWeight: 500, lineHeight: '1.45' }}>
                                            {palvelu.perustelu}
                                        </p>
                                    )}

                                    {shownDesc && (
                                        <div style={{ margin: '0.25rem 0 0.65rem 0' }}>
                                            <p style={{ margin: 0, color: '#475569', lineHeight: '1.45', whiteSpace: 'pre-line' }}>
                                                {shownDesc}
                                            </p>
                                            {isLongDesc && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleToggleDescription(palvelu.id)}
                                                    style={{
                                                        marginTop: '0.25rem',
                                                        border: 'none',
                                                        background: 'none',
                                                        padding: 0,
                                                        color: 'var(--color-primary)',
                                                        fontSize: '0.78rem',
                                                        fontWeight: 500,
                                                        cursor: 'pointer',
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '2px'
                                                    }}
                                                >
                                                    {isExpanded ? <><ChevronUp size={13} /> Näytä vähemmän</> : <><ChevronDown size={13} /> Lue koko kuvaus</>}
                                                </button>
                                            )}
                                        </div>
                                    )}

                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', borderTop: '1px solid #f1f5f9', paddingTop: '0.55rem' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                                            {typeof setSelectedRecommendedIds === 'function' && (
                                                <button
                                                    type="button"
                                                    className={`btn ${isSelected ? 'btn--success' : 'btn--secondary'}`}
                                                    onClick={() => handleToggleRecommended(palvelu.id)}
                                                    style={{
                                                        fontSize: '0.76rem',
                                                        padding: '0.25rem 0.65rem',
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '0.3rem',
                                                        backgroundColor: isSelected ? 'var(--color-success)' : '#fff',
                                                        color: isSelected ? '#fff' : '#0f172a',
                                                        borderColor: isSelected ? 'var(--color-success)' : '#cbd5e1'
                                                    }}
                                                >
                                                    {isSelected ? <CheckCircle size={13} /> : <PlusCircle size={13} />}
                                                    {isSelected ? 'Valittu suunnitelmaan' : 'Lisää suunnitelmaan'}
                                                </button>
                                            )}

                                            {palvelu.plan_text && (
                                                <button
                                                    type="button"
                                                    className="btn btn--secondary"
                                                    onClick={() => handleCopyPlanText(palvelu.plan_text, palvelu.id)}
                                                    style={{
                                                        fontSize: '0.76rem',
                                                        padding: '0.25rem 0.65rem',
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '0.3rem',
                                                        borderColor: copiedId === palvelu.id ? '#16a34a' : undefined
                                                    }}
                                                >
                                                    {copiedId === palvelu.id ? <CheckCircle size={13} color="#16a34a" /> : <Copy size={13} />}
                                                    {copiedId === palvelu.id ? 'Kopioitu!' : 'Kopioi teksti'}
                                                </button>
                                            )}
                                        </div>

                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
                                            {palvelu.url && (
                                                <a href={palvelu.url} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', color: 'var(--color-primary)', textDecoration: 'none', fontWeight: 500 }}>
                                                    Lisätiedot <ExternalLink size={13} />
                                                </a>
                                            )}
                                            {palvelu.brochure_url && (
                                                <a href={palvelu.brochure_url} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', color: 'var(--color-success)', textDecoration: 'none', fontWeight: 500 }}>
                                                    Esite <FileText size={13} />
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* KOULUTUSHISTORIA JA EHDOTUKSET */}
            <div className="panel-ai-edu" style={{ backgroundColor: '#f8fafc', padding: '1rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <label className="icon-label"><GraduationCap size={16} /> Koulutushistoria</label>
                {suoritetut_koulutukset && suoritetut_koulutukset.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
                        {suoritetut_koulutukset.map((edu, i) => {
                            const isAborted = edu.valmis === false || (edu.tutkinto || '').toLowerCase().includes('(keskeytynyt)');
                            return (
                                <div
                                    key={i}
                                    style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: '12px',
                                        backgroundColor: isAborted ? '#fffbeb' : '#fff',
                                        padding: '8px 10px',
                                        borderRadius: '6px',
                                        border: isAborted ? '1px solid #fde68a' : '1px solid #cbd5e1',
                                        fontSize: '0.85rem'
                                    }}
                                >
                                    <strong style={{ color: isAborted ? '#92400e' : '#0f172a' }}>{edu.tutkinto}</strong>
                                    {edu.vuosi && (
                                        <span style={{ color: '#64748b', whiteSpace: 'nowrap', flexShrink: 0 }}>
                                            {edu.vuosi}
                                        </span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <p style={{ fontSize: '0.85rem', color: '#94a3b8', fontStyle: 'italic' }}>Ei selkeitä tutkintoja havaittu.</p>
                )}

                {koulutusehdotukset && koulutusehdotukset.length > 0 && (
                    <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px dashed #cbd5e1' }}>
                        <label className="icon-label" style={{ color: '#b45309' }}><Lightbulb size={16} /> Tekoälyn koulutusideat</label>
                        <ul style={{ margin: '0.5rem 0 0 1rem', padding: 0, fontSize: '0.85rem', color: '#b45309', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {koulutusehdotukset.map((ehdotus, idx) => (
                                <li key={idx}>{ehdotus}</li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>

            {/* TAVOITEAMMATTI JA IDEAT */}
            <div className="card-inner-sm">
                <label className="icon-label text-success"><Briefcase size={16} /> Tavoiteammatti (ESCO)</label>
                {escoProfession ? (
                    <Tag type="success" onRemove={() => setEscoProfession('')}>{escoProfession}</Tag>
                ) : (
                    <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.4rem' }}>
                        <input
                            type="text"
                            className="form-input"
                            value={manualEsco}
                            onChange={(e) => setManualEsco(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleApplyManualEsco();
                                }
                            }}
                            placeholder="Kirjoita tavoiteammatti..."
                            style={{ fontSize: '0.85rem', padding: '0.35rem 0.6rem' }}
                        />
                        <button
                            type="button"
                            className="btn btn--secondary"
                            onClick={handleApplyManualEsco}
                            disabled={!manualEsco.trim()}
                            style={{ padding: '0.35rem 0.6rem', display: 'flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}
                            title="Lisää tavoiteammatti"
                        >
                            <Plus size={15} /> Lisää
                        </button>
                    </div>
                )}

                {vaihtoehtoiset_ammatit && vaihtoehtoiset_ammatit.length > 0 && (
                    <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px dashed var(--color-border)' }}>
                        <span className="stat-label mb-2 block">Vaihtoehtoiset urapolut (klikkaa valitaksesi):</span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                            {vaihtoehtoiset_ammatit.map((alt, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    onClick={() => setEscoProfession(alt)}
                                    style={{
                                        backgroundColor: '#fff',
                                        border: '1px solid var(--color-border)',
                                        color: 'var(--color-text-secondary)',
                                        borderRadius: '999px',
                                        padding: '0.2rem 0.65rem',
                                        fontSize: '0.8rem',
                                        cursor: 'pointer'
                                    }}
                                    title="Aseta tavoiteammatiksi"
                                >
                                    {alt}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {tilaTyoton && (
                    <div style={{ marginTop: '1rem' }}>
                        <Tag type="warning" onRemove={() => {}}>Työtön työnhakija</Tag>
                    </div>
                )}
            </div>

            {/* HAVAITUT PALVELUT */}
            {aktiivisetPalvelut && aktiivisetPalvelut.length > 0 && (
                <div className="card-inner-sm" style={{ borderLeft: '4px solid var(--color-success)', gridColumn: 'span 2', backgroundColor: '#f0fdf4' }}>
                    <label className="icon-label text-success"><CalendarClock size={16} /> Havaitut palvelut ja opinnot</label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
                        {aktiivisetPalvelut.map((srv, idx) => {
                            const def = ENTITY_DEFINITIONS[srv.entity_key];
                            const displayTitle = def ? def.label : (srv.data?.palvelutyyppi || srv.entity_key);
                            const tarkenne = srv.data?.tarkenne || srv.data?.nimi;
                            const dateText = [srv.data?.alku, srv.data?.loppu].filter(Boolean).join(' – ');
                            const completed = isServiceCompleted(srv);

                            return (
                                <div
                                    key={srv.id || idx}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: '12px',
                                        backgroundColor: completed ? '#f8fafc' : '#fff',
                                        padding: '8px 12px',
                                        borderRadius: '6px',
                                        border: completed ? '1px solid #e2e8f0' : '1px solid #bbf7d0',
                                        fontSize: '0.85rem',
                                        opacity: completed ? 0.85 : 1
                                    }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                                        <strong style={{ color: completed ? '#475569' : '#166534' }}>{displayTitle}</strong>
                                        {tarkenne && tarkenne.toLowerCase() !== displayTitle.toLowerCase() && (
                                            <span style={{ color: '#64748b', fontStyle: 'italic' }}>({tarkenne})</span>
                                        )}
                                        {srv.meta?.tila && (
                                            <span style={{
                                                fontSize: '0.75rem',
                                                backgroundColor: completed ? '#e2e8f0' : '#dcfce7',
                                                color: completed ? '#475569' : '#166534',
                                                padding: '1px 6px',
                                                borderRadius: '4px'
                                            }}>
                                                {srv.meta.tila}
                                            </span>
                                        )}
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                                        {dateText ? (
                                            <span style={{
                                                backgroundColor: completed ? '#f1f5f9' : '#f0fdf4',
                                                padding: '2px 8px',
                                                borderRadius: '12px',
                                                color: completed ? '#64748b' : '#166534',
                                                fontWeight: 'bold',
                                                whiteSpace: 'nowrap'
                                            }}>
                                                {dateText}
                                            </span>
                                        ) : (
                                            <span style={{
                                                backgroundColor: '#f1f5f9',
                                                padding: '2px 8px',
                                                borderRadius: '12px',
                                                color: '#64748b',
                                                fontSize: '0.78rem',
                                                fontStyle: 'italic',
                                                whiteSpace: 'nowrap'
                                            }}>
                                                Ajankohta avoin
                                            </span>
                                        )}
                                        {typeof setAktiivisetPalvelut === 'function' && (
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveService(idx)}
                                                title="Poista listalta ennen siirtoa"
                                                style={{ border: 'none', background: 'none', color: '#ef4444', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center' }}
                                            >
                                                <Trash2 size={15} />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* AMMATILLISET HUOMIOT */}
            <div className="card-inner-sm" style={{ gridColumn: 'span 2' }}>
                <label className="icon-label text-primary"><TagIcon size={16} /> Ammatilliset huomiot</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                    {activeTriggers.length > 0 ? activeTriggers.map((trigger, idx) => (
                        <Tag key={idx} type="primary" onRemove={() => setActiveTriggers((prev) => prev.filter((t) => t !== trigger))}>{trigger}</Tag>
                    )) : <span className="stat-label" style={{ fontStyle: 'italic' }}>Ei erityishuomioita.</span>}
                </div>
            </div>
        </div>
    );
};

export default Step2Results;