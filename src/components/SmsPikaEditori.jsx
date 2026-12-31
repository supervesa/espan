import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
    MessageSquare,
    ClipboardPaste,
    Copy,
    Check,
    Trash2,
    Phone,
    MapPin,
    RotateCcw,
    AlertCircle
} from 'lucide-react';

const SMS_CODE_REGEX = /\bESP-(\d{6})-(\d{4})-([PK])-([A-Z0-9]{2})(?:-(M3|M4|IK|MK))?(?:-(T))?\b/i;

const WEEKDAYS_ESSIVE = [
    'sunnuntaina',
    'maanantaina',
    'tiistaina',
    'keskiviikkona',
    'torstaina',
    'perjantaina',
    'lauantaina'
];

const RULE_TYPE_OPTIONS = [
    { code: 'TH', label: 'Työnhakukeskustelu (TH)', text: 'työnhakukeskustelu' },
    { code: 'TK', label: 'Täydentävä työnhakukeskustelu (TK)', text: 'täydentävä työnhakukeskustelu' },
    { code: 'AH', label: 'Alkuhaastattelu (AH)', text: 'alkuhaastattelu' },
    { code: 'AK', label: 'Aktivointijakso (AK)', text: 'täydentävä työnhakukeskustelu' },
    { code: '46', label: 'Palvelun päättyminen 46 § (46)', text: 'työnhakukeskustelu' }
];

const LOCATION_DEFAULTS = {
    M3: 'Malminkatu 34, 3. krs, 00100 Helsinki',
    M4: 'Malminkatu 34, 4. krs, 00100 Helsinki',
    IK: 'Asiakkaankatu 3A, 00930 Helsinki',
    MK: 'Malminkatu 34, 00100 Helsinki'
};

const formatDatePhrase = (isoDateStr) => {
    if (!isoDateStr) return '';
    const parts = isoDateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return '';

    const [year, month, day] = parts;
    const target = new Date(year, month - 1, day);
    if (Number.isNaN(target.getTime())) return '';

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    target.setHours(0, 0, 0, 0);

    const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    const weekday = WEEKDAYS_ESSIVE[target.getDay()];
    const dateFi = `${day}.${month}.${year}`;

    if (diffDays === 0) return `tänään ${weekday} ${dateFi}`;
    if (diffDays === 1) return `huomenna ${weekday} ${dateFi}`;
    return `${weekday} ${dateFi}`;
};

const parseEspCode = (rawInput) => {
    if (!rawInput || !rawInput.trim()) return null;
    const match = rawInput.match(SMS_CODE_REGEX);
    if (!match) return null;

    const [, yymmdd, hhmm, modeChar, rawTypeCode, rawLocCode, tulkkiFlag] = match;
    const year = 2000 + parseInt(yymmdd.slice(0, 2), 10);
    const month = parseInt(yymmdd.slice(2, 4), 10);
    const day = parseInt(yymmdd.slice(4, 6), 10);
    const hh = hhmm.slice(0, 2);
    const mm = hhmm.slice(2, 4);

    if (month < 1 || month > 12 || day < 1 || day > 31) return null;

    const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const upperType = rawTypeCode.toUpperCase();
    const validType = RULE_TYPE_OPTIONS.some((o) => o.code === upperType) ? upperType : 'TH';

    return {
        rawCode: match[0].toUpperCase(),
        date: isoDate,
        time: `${hh}:${mm}`,
        mode: modeChar.toUpperCase() === 'K' ? 'kaynti' : 'puhelu',
        typeCode: validType,
        locationCode: rawLocCode ? rawLocCode.toUpperCase() : 'M3',
        needsInterpreter: Boolean(tulkkiFlag)
    };
};

function SmsPikaEditori({ allPieces = [] }) {
    const codeInputRef = useRef(null);

    const [codeInput, setCodeInput] = useState('');
    const [parseError, setParseError] = useState('');
    const [parsedCodeTag, setParsedCodeTag] = useState('');

    const [date, setDate] = useState('');
    const [time, setTime] = useState('');
    const [mode, setMode] = useState('puhelu');
    const [typeCode, setTypeCode] = useState('TH');
    const [locationCode, setLocationCode] = useState('M3');
    const [needsInterpreter, setNeedsInterpreter] = useState(false);

    const [messageText, setMessageText] = useState('');
    const [isManuallyEdited, setIsManuallyEdited] = useState(false);
    const [copyDone, setCopyDone] = useState(false);

    useEffect(() => {
        codeInputRef.current?.focus();
    }, []);

    // Luetaan osoitteet ja asiantuntijan nimi tietokannan vakiomuuttujista
    const dbVars = useMemo(() => {
        return allPieces
            .filter((p) => p.category === 'Vakiomuuttuja')
            .reduce((acc, curr) => {
                acc[curr.title] = curr.content;
                return acc;
            }, {});
    }, [allPieces]);

    const expertName = dbVars.expertName || 'Vesa Nessling';

    const locationOptions = useMemo(
        () => [
            { code: 'M3', label: 'Malminkatu 3. krs (M3)', address: dbVars.malminkatu_3krs || LOCATION_DEFAULTS.M3 },
            { code: 'M4', label: 'Malminkatu 4. krs (M4)', address: dbVars.malminkatu_4krs || LOCATION_DEFAULTS.M4 },
            { code: 'IK', label: 'Itäkeskus (IK)', address: dbVars.itakeskus || LOCATION_DEFAULTS.IK },
            { code: 'MK', label: 'Malminkatu, yleinen (MK)', address: LOCATION_DEFAULTS.MK }
        ],
        [dbVars]
    );

    const generatedMessage = useMemo(() => {
        if (!date || !time) return '';

        const datePhrase = formatDatePhrase(date);
        const typeObj = RULE_TYPE_OPTIONS.find((o) => o.code === typeCode) || RULE_TYPE_OPTIONS[0];
        const reason = typeObj.text;

        if (mode === 'kaynti') {
            const locObj = locationOptions.find((l) => l.code === locationCode) || locationOptions[0];
            const tulkkiLine = needsInterpreter ? 'Tapaamiseen osallistuu tulkki. ' : '';

            return [
                'Tervehdys Helsingin työllisyyspalveluista!',
                '',
                `Kutsun sinut tapaamiseen ${datePhrase} klo ${time}.`,
                `Paikka: ${locObj.address}`,
                `Tapaamisen aiheena on ${reason}.`,
                '',
                `${tulkkiLine}Et tarvitse tapaamiseen erillistä valmistautumista. Jos aika ei sovi, vastaathan tähän viestiin lyhyesti, niin sovitaan toinen aika – näin asiasi etenee palvelumallin mukaisesti.`,
                '',
                `Terveisin, ${expertName}, Helsingin työllisyyspalvelut`
            ].join('\n');
        }

        const tulkkiLine = needsInterpreter ? 'Puheluun osallistuu tulkki. ' : '';

        return [
            'Tervehdys Helsingin työllisyyspalveluista!',
            '',
            `Tavoittelen sinua puhelimitse ${datePhrase} klo ${time}. Puhelun aiheena on ${reason}.`,
            '',
            `Soitan sinulle 09 310 -alkuisesta numerosta. ${tulkkiLine}Et tarvitse puheluun erillistä valmistautumista. Jos aika ei sovi, vastaathan tähän viestiin lyhyesti, niin sovitaan toinen aika – näin asiasi etenee palvelumallin mukaisesti.`,
            '',
            `Terveisin, ${expertName}, Helsingin työllisyyspalvelut`
        ].join('\n');
    }, [date, time, mode, typeCode, locationCode, needsInterpreter, locationOptions, expertName]);

    useEffect(() => {
        if (!isManuallyEdited) {
            setMessageText(generatedMessage);
        }
    }, [generatedMessage, isManuallyEdited]);

    const applyCodeText = (value) => {
        setCodeInput(value);

        if (!value.trim()) {
            setParseError('');
            setParsedCodeTag('');
            return;
        }

        const parsed = parseEspCode(value);
        if (!parsed) {
            setParseError('Viitekoodia ei tunnistettu. Odotettu muoto esim. ESP-270302-1345-K-TH-M3 tai ESP-260515-1300-P-TK.');
            setParsedCodeTag('');
            return;
        }

        setParseError('');
        setParsedCodeTag(parsed.rawCode);
        setDate(parsed.date);
        setTime(parsed.time);
        setMode(parsed.mode);
        setTypeCode(parsed.typeCode);
        if (parsed.mode === 'kaynti') {
            setLocationCode(parsed.locationCode);
        }
        setNeedsInterpreter(parsed.needsInterpreter);
        setIsManuallyEdited(false);
    };

    const handlePasteFromClipboard = async () => {
        try {
            const text = await navigator.clipboard.readText();
            if (text) {
                applyCodeText(text);
            }
        } catch (err) {
            setParseError('Selain esti suoran liittämisen – liitä koodi kenttään komennolla Ctrl+V / Cmd+V.');
            codeInputRef.current?.focus();
        }
    };

    const handleClear = () => {
        setCodeInput('');
        setParseError('');
        setParsedCodeTag('');
        setDate('');
        setTime('');
        setMode('puhelu');
        setTypeCode('TH');
        setLocationCode('M3');
        setNeedsInterpreter(false);
        setMessageText('');
        setIsManuallyEdited(false);
        codeInputRef.current?.focus();
    };

    const handleCopyMessage = () => {
        if (!messageText) return;

        const onSuccess = () => {
            setCopyDone(true);
            setTimeout(() => setCopyDone(false), 2200);
        };

        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(messageText).then(onSuccess).catch(() => fallbackCopy(messageText, onSuccess));
        } else {
            fallbackCopy(messageText, onSuccess);
        }
    };

    const fallbackCopy = (text, onSuccess) => {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
            if (document.execCommand('copy')) onSuccess();
        } catch (err) {
            console.error('Kopiointi epäonnistui:', err);
        }
        document.body.removeChild(textArea);
    };

    const handleFieldChange = (setter) => (value) => {
        setter(value);
        setIsManuallyEdited(false);
    };

    return (
        <div className="section-container" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
                <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
                    <MessageSquare color="var(--color-primary)" size={22} /> Pikakutsu (SMS)
                </h2>
                {parsedCodeTag && (
                    <span style={{ fontFamily: 'monospace', fontSize: '0.8rem', fontWeight: 700, padding: '0.25rem 0.6rem', borderRadius: '999px', backgroundColor: '#ecfdf5', color: '#065f46', border: '1px solid #a7f3d0' }}>
                        ✓ {parsedCodeTag}
                    </span>
                )}
            </div>

            {/* 1. VIITEKOODIN LIITTÄMINEN */}
            <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                    Liitä kalenterin SMS-viite (esim. ESP-270302-1345-K-TH-M3)
                </label>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <input
                        ref={codeInputRef}
                        type="text"
                        className="form-input"
                        value={codeInput}
                        onChange={(e) => applyCodeText(e.target.value)}
                        placeholder="Liitä ESP-... viitekoodi kalenterista tai syötä tiedot alle käsin"
                        style={{ flex: '1 1 260px', fontFamily: 'monospace', fontSize: '0.95rem', backgroundColor: '#fff' }}
                    />
                    <button
                        type="button"
                        onClick={handlePasteFromClipboard}
                        className="btn"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                    >
                        <ClipboardPaste size={16} /> Liitä
                    </button>
                    <button
                        type="button"
                        onClick={handleClear}
                        className="btn btn--secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                        title="Tyhjennä kentät"
                    >
                        <Trash2 size={16} /> Tyhjennä
                    </button>
                </div>

                {parseError && (
                    <div style={{ marginTop: '0.5rem', padding: '0.55rem 0.75rem', borderRadius: '6px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <AlertCircle size={15} style={{ flexShrink: 0 }} />
                        <span>{parseError}</span>
                    </div>
                )}
            </div>

            {/* 2. PURETUT / KÄSIN SÄÄDETTÄVÄT KENTÄT */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.85rem', padding: '1rem', borderRadius: '8px', backgroundColor: 'var(--color-background-alt)', border: '1px solid var(--color-border)', marginBottom: '1.25rem' }}>
                <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.3rem' }}>Päivämäärä</label>
                    <input
                        type="date"
                        className="form-input"
                        value={date}
                        onChange={(e) => handleFieldChange(setDate)(e.target.value)}
                        style={{ width: '100%', backgroundColor: '#fff' }}
                    />
                </div>

                <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.3rem' }}>Kellonaika</label>
                    <input
                        type="time"
                        className="form-input"
                        value={time}
                        onChange={(e) => handleFieldChange(setTime)(e.target.value)}
                        style={{ width: '100%', backgroundColor: '#fff' }}
                    />
                </div>

                <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.3rem' }}>Tapaamistapa</label>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                            type="button"
                            onClick={() => handleFieldChange(setMode)('puhelu')}
                            className={`btn ${mode !== 'puhelu' ? 'btn--secondary' : ''}`}
                            style={{ flex: 1, padding: '0.5rem 0.6rem', fontSize: '0.82rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.35rem' }}
                        >
                            <Phone size={14} /> Puhelu
                        </button>
                        <button
                            type="button"
                            onClick={() => handleFieldChange(setMode)('kaynti')}
                            className={`btn ${mode !== 'kaynti' ? 'btn--secondary' : ''}`}
                            style={{ flex: 1, padding: '0.5rem 0.6rem', fontSize: '0.82rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.35rem' }}
                        >
                            <MapPin size={14} /> Käynti
                        </button>
                    </div>
                </div>

                <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.3rem' }}>Keskustelun laatu</label>
                    <select
                        className="modern-select"
                        value={typeCode}
                        onChange={(e) => handleFieldChange(setTypeCode)(e.target.value)}
                        style={{ width: '100%' }}
                    >
                        {RULE_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.code} value={opt.code}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                </div>

                {mode === 'kaynti' && (
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.3rem' }}>Toimipiste</label>
                        <select
                            className="modern-select"
                            value={locationCode}
                            onChange={(e) => handleFieldChange(setLocationCode)(e.target.value)}
                            style={{ width: '100%' }}
                        >
                            {locationOptions.map((loc) => (
                                <option key={loc.code} value={loc.code}>
                                    {loc.label}
                                </option>
                            ))}
                        </select>
                    </div>
                )}

                <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: '0.35rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>
                        <input
                            type="checkbox"
                            checked={needsInterpreter}
                            onChange={(e) => handleFieldChange(setNeedsInterpreter)(e.target.checked)}
                            style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                        />
                        Tulkki osallistuu
                    </label>
                </div>
            </div>

            {/* 3. VALMIS MUOKATTAVA PIKAKUTSU */}
            <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <label style={{ fontSize: '0.85rem', fontWeight: 700 }}>
                        Valmis pikakutsu (SMS){date ? ` — ${formatDatePhrase(date)}${time ? ` klo ${time}` : ''}` : ''}
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        {isManuallyEdited && (
                            <button
                                type="button"
                                onClick={() => setIsManuallyEdited(false)}
                                className="btn btn--secondary"
                                style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                            >
                                <RotateCcw size={13} /> Palauta oletusteksti
                            </button>
                        )}
                        <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                            {messageText.length} merkkiä
                        </span>
                    </div>
                </div>

                <textarea
                    className="form-input"
                    rows={9}
                    value={messageText}
                    onChange={(e) => {
                        setMessageText(e.target.value);
                        setIsManuallyEdited(true);
                    }}
                    placeholder="Liitä kalenterin SMS-viite yläpuolelle tai valitse päivämäärä ja kellonaika, niin pikakutsu muodostuu tähän."
                    style={{ width: '100%', fontSize: '0.95rem', lineHeight: 1.55, padding: '0.9rem', backgroundColor: '#fff', resize: 'vertical', marginBottom: '1rem' }}
                />

                <button
                    type="button"
                    onClick={handleCopyMessage}
                    disabled={!messageText}
                    className="btn"
                    style={{ width: '100%', padding: '0.9rem', fontSize: '1rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem' }}
                >
                    {copyDone ? <Check size={18} /> : <Copy size={18} />}
                    {copyDone ? 'Pikakutsu kopioitu leikepöydälle!' : 'Kopioi pikakutsu (SMS)'}
                </button>
            </div>
        </div>
    );
}

export default SmsPikaEditori;