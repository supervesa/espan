// --- src/components/sections/Suunnitelma/UraAnalyzer/Step1Input.jsx ---
import React, { useRef } from 'react';
import { Eye, ShieldAlert, ShieldCheck, FileText, FileJson, Briefcase, GraduationCap, CalendarClock } from 'lucide-react';
import { COMPANY_PATTERN, SCHOOL_PATTERN, HETU_PATTERN, SINGLE_DATE_PATTERN } from '../../../../utils/regex/core';

const Step1Input = ({ rawData, setRawData, hasRisks, onAutoAnonymize, isAnalyzing, protectedDates = [], jsonPreview = null }) => {
    const textareaRef = useRef(null);
    const isJson = Boolean(jsonPreview?.isJson);

    const getHighlightedAnonymizationHTML = (text) => {
        if (!text) return '<span style="color: var(--color-text-muted); font-style: italic;">Liitä teksti tai URA-JSON alla olevaan kenttään nähdäksesi esikatselun...</span>';
        let html = text.replace(/</g, "<").replace(/>/g, ">");

        const greenStyle = 'background-color: #d1fae5; color: #065f46; padding: 2px 4px; border-radius: 4px; font-weight: 600; border: 1px solid #34d399; font-size: 0.85em; margin: 0 2px;';
        const redStyle = 'background-color: #fee2e2; color: #991b1b; padding: 2px 4px; border-radius: 4px; font-weight: 600; border: 1px dashed #f87171; font-size: 0.85em; margin: 0 2px; cursor: help;';
        const warningStyle = 'background-color: #fffbeb; color: #b45309; padding: 2px 4px; border-radius: 4px; font-weight: 600; border: 1px dashed #fbbf24; font-size: 0.85em; margin: 0 2px; cursor: help;';

        // 1. Suojataan tärkeät päivät HTML-muotoilulta
        protectedDates.forEach((date, i) => {
            const regex = new RegExp(`\\b${date.replace(/\./g, '\\.')}\\b`, 'g');
            html = html.replace(regex, `__PROTECTED_HTML_${i}__`);
        });

        // 2. Värjätään muut riskit
        html = html.replace(/(\[ORGANISAATIO\]|\[OPPILAITOS\]|\[HETU\]|\[PVM: \d{2}\/\d{4}\])/g, `<span style="${greenStyle}">$1</span>`);
        html = html.replace(COMPANY_PATTERN, `<span style="${redStyle}">$&</span>`);
        html = html.replace(SCHOOL_PATTERN, `<span style="${redStyle}">$&</span>`);
        html = html.replace(HETU_PATTERN, `<span style="${redStyle}">$&</span>`);
        html = html.replace(SINGLE_DATE_PATTERN, `<span style="${warningStyle}" title="Päivämäärä yksinkertaistetaan muotoon KK/VVVV">$&</span>`);

        // 3. Palautetaan tärkeät päivät normaalina mustana tekstinä
        protectedDates.forEach((date, i) => {
            html = html.replace(new RegExp(`__PROTECTED_HTML_${i}__`, 'g'), date);
        });

        return html.replace(/\n/g, '<br />');
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <p style={{ margin: 0, color: 'var(--color-text-secondary)' }}>
                Liitä asiakkaan URA-historia tekstinä tai suoraan JSON-muodossa alle. JSON puretaan välittömästi selaimen muistissa ilman tietokantatallennusta.
            </p>

            <div 
                className="card-inner-sm" 
                style={{
                    backgroundColor: isJson ? '#f0fdf4' : '#f8fafc',
                    border: isJson ? '1px solid #86efac' : '1px solid #e2e8f0',
                    cursor: 'text'
                }}
                onClick={() => textareaRef.current && textareaRef.current.focus()}
                title="Klikkaa muokataksesi (Siirtää kursorin alempaan kenttään)"
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', borderBottom: isJson ? '1px solid #bbf7d0' : '1px solid #e2e8f0', paddingBottom: '0.5rem' }}>
                    <label className="icon-label text-primary" style={{ margin: 0, color: isJson ? '#166534' : undefined }}>
                        {isJson ? <FileJson size={16} /> : <Eye size={16} />}
                        {isJson ? 'Tunnistettu URA/TMT-JSON' : 'Koneen lukema esikatselu'}
                    </label>
                    {isJson ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#059669', fontSize: '0.85rem', fontWeight: 600 }}>
                            <ShieldCheck size={16} /> Paikallinen purku (ei tietokantaan)
                        </span>
                    ) : hasRisks ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#b91c1c', fontSize: '0.85rem', fontWeight: 600 }}>
                            <ShieldAlert size={16} /> Data vaatii siistimistä
                        </span>
                    ) : rawData.length > 0 ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#059669', fontSize: '0.85rem', fontWeight: 600 }}>
                            <ShieldCheck size={16} /> Teksti on puhdas
                        </span>
                    ) : null}
                </div>

                {isJson ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '0.25rem 0', fontSize: '0.9rem', color: '#1e293b' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#fff', padding: '4px 10px', borderRadius: '6px', border: '1px solid #bbf7d0' }}>
                                <Briefcase size={15} color="#166534" />
                                <strong>{jsonPreview.summary.workCount}</strong> työsuhdetta
                            </span>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#fff', padding: '4px 10px', borderRadius: '6px', border: '1px solid #bbf7d0' }}>
                                <GraduationCap size={15} color="#166534" />
                                <strong>{jsonPreview.summary.eduCount}</strong> koulutusta
                            </span>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#fff', padding: '4px 10px', borderRadius: '6px', border: '1px solid #bbf7d0' }}>
                                <CalendarClock size={15} color="#166534" />
                                <strong>{jsonPreview.summary.serviceCount}</strong> palvelua
                                {jsonPreview.summary.serviceCount > 0 && (
                                    <span style={{ color: '#64748b', fontSize: '0.8rem' }}>
                                        ({jsonPreview.summary.activeServiceCount} akt., {jsonPreview.summary.completedServiceCount} päätt.)
                                    </span>
                                )}
                            </span>
                        </div>
                        <p style={{ margin: 0, fontSize: '0.82rem', color: '#475569' }}>
                            Henkilö-, työnantaja- ja oppilaitostiedot suodatetaan automaattisesti pois purun yhteydessä. Paina alhaalta <strong>Pura JSON paikallisesti</strong> tarkistaaksesi tulokset.
                        </p>
                    </div>
                ) : (
                    <div 
                        style={{ 
                            minHeight: '80px', maxHeight: '200px', overflowY: 'auto', 
                            fontFamily: 'monospace', fontSize: '0.9rem', 
                            lineHeight: '1.6', color: '#334155'
                        }}
                        dangerouslySetInnerHTML={{ __html: getHighlightedAnonymizationHTML(rawData) }}
                    />
                )}
            </div>

            {!isJson && (
                <div style={{ display: 'flex', justifyContent: 'center', margin: '-0.5rem 0' }}>
                    <button 
                        className={`btn ${hasRisks ? 'btn--primary' : 'btn--secondary'}`}
                        onClick={onAutoAnonymize}
                        disabled={!hasRisks}
                        style={{ 
                            display: 'flex', alignItems: 'center', gap: '0.5rem', 
                            borderRadius: '999px', padding: '0.5rem 1.5rem',
                            boxShadow: hasRisks ? '0 4px 6px -1px rgba(0, 0, 0, 0.1)' : 'none',
                            transition: 'all 0.2s'
                        }}
                    >
                        {hasRisks ? <ShieldAlert size={18} /> : <ShieldCheck size={18} />}
                        Siisti tiedot automaattisesti
                    </button>
                </div>
            )}

            <div>
                <label className="icon-label" style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                    <span><FileText size={16} style={{ display: 'inline', verticalAlign: 'text-bottom', marginRight: '0.4rem' }}/> Muokattava syöttökenttä</span>
                    <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', fontWeight: 'normal' }}>Voit liittää tekstiä tai yhden/useamman JSON-lohkon</span>
                </label>
                <textarea 
                    ref={textareaRef}
                    className="form-input text-mono" 
                    rows="10" 
                    value={rawData} 
                    onChange={(e) => setRawData(e.target.value)} 
                    disabled={isAnalyzing}
                    placeholder="Liitä URA-historia tekstinä tai JSON-muodossa tänne..."
                />
            </div>
        </div>
    );
};

export default Step1Input;