// --- src/utils/nightfright.js ---

const DEFAULT_API_BASE = 'https://nsg.asuscomm.com';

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

export const encryptNightfright = async (
    payloadObj,
    publicKeyPem = import.meta.env.VITE_PUBLIC_RSA_KEY
) => {
    if (!publicKeyPem) {
        throw new Error('Julkinen RSA-avain puuttuu (VITE_PUBLIC_RSA_KEY).');
    }

    const data = new TextEncoder().encode(JSON.stringify(payloadObj));
    const aesKey = await window.crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        true,
        ['encrypt']
    );
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encryptedData = await window.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        aesKey,
        data
    );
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
    const encryptedAesKey = await window.crypto.subtle.encrypt(
        { name: 'RSA-OAEP' },
        rsaPubKey,
        exportedAesKey
    );

    return {
        nf_key: arrayBufferToBase64(encryptedAesKey),
        nf_iv: arrayBufferToBase64(iv),
        nf_data: arrayBufferToBase64(encryptedData)
    };
};

export const postNightfright = async (endpointPath, payloadObj) => {
    const apiKey = import.meta.env.VITE_PYTHON_API_KEY;
    if (!apiKey) {
        throw new Error('Python API -avain puuttuu (VITE_PYTHON_API_KEY).');
    }

    const encryptedPayload = await encryptNightfright(payloadObj);
    const url = endpointPath.startsWith('http')
        ? endpointPath
        : `${DEFAULT_API_BASE}${endpointPath}`;

    const response = await fetch(url, {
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

    return await response.json();
};