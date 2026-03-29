/**
 * @license
 * Copyright 2026 Google LLC. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */

// [START maps_placeid_from_share_link]
const shareUrlInput = document.getElementById('share-url-input') as HTMLInputElement;
const shareUrlButton = document.getElementById('share-url-btn') as HTMLButtonElement;
const placeIdOutput = document.getElementById('place-id-output') as HTMLInputElement;
const statusElement = document.getElementById('status') as HTMLDivElement;

function setStatus(message: string, hasError = false) {
    statusElement.textContent = message;
    statusElement.classList.toggle('error', hasError);
}

function extractPlaceIdFromText(value: string): string | null {
    const match = value.match(/ChI[A-Za-z0-9_-]{8,}/);
    return match ? match[0] : null;
}

function decodeSegment(value: string): string {
    const plusAsSpace = value.replace(/\+/g, ' ');
    try {
        return decodeURIComponent(plusAsSpace);
    } catch {
        return plusAsSpace;
    }
}

function isGoogleMapsHost(hostname: string): boolean {
    return (
        hostname === 'maps.app.goo.gl' ||
        hostname === 'goo.gl' ||
        /(^|\.)google\.[a-z.]+$/i.test(hostname)
    );
}

type ParsedResult =
    | { placeId: string; textQuery?: undefined; error?: undefined }
    | { textQuery: string; placeId?: undefined; error?: undefined }
    | { error: string; placeId?: undefined; textQuery?: undefined };

function parseShareUrl(rawInput: string): ParsedResult {
    const directPlaceId = extractPlaceIdFromText(rawInput);
    if (directPlaceId) {
        return { placeId: directPlaceId };
    }

    const inputWithProtocol = /^https?:\/\//i.test(rawInput)
        ? rawInput
        : `https://${rawInput}`;

    let url: URL;
    try {
        url = new URL(inputWithProtocol);
    } catch {
        return { error: 'Paste a valid Google Maps share URL.' };
    }

    if (!isGoogleMapsHost(url.hostname.toLowerCase())) {
        return { error: 'Use a Google Maps share URL.' };
    }

    const queryPlaceId =
        url.searchParams.get('query_place_id') ||
        url.searchParams.get('place_id');
    const queryPlaceIdMatch = queryPlaceId
        ? extractPlaceIdFromText(queryPlaceId)
        : null;

    if (queryPlaceIdMatch) {
        return { placeId: queryPlaceIdMatch };
    }

    const queryText = url.searchParams.get('q') || url.searchParams.get('query');
    if (queryText) {
        const placeIdFromQuery = extractPlaceIdFromText(queryText);
        if (placeIdFromQuery) {
            return { placeId: placeIdFromQuery };
        }

        const cleanedQuery = queryText.replace(/^place_id:/i, '').trim();
        if (cleanedQuery) {
            return { textQuery: decodeSegment(cleanedQuery) };
        }
    }

    const dataValue = url.searchParams.get('data');
    const placeIdFromData = dataValue ? extractPlaceIdFromText(dataValue) : null;
    if (placeIdFromData) {
        return { placeId: placeIdFromData };
    }

    const pathSegments = url.pathname
        .split('/')
        .filter(Boolean)
        .map((segment) => decodeSegment(segment));
    const placeIndex = pathSegments.indexOf('place');
    if (placeIndex >= 0 && pathSegments[placeIndex + 1]) {
        return { textQuery: pathSegments[placeIndex + 1] };
    }

    const searchIndex = pathSegments.indexOf('search');
    if (searchIndex >= 0 && pathSegments[searchIndex + 1]) {
        return { textQuery: pathSegments[searchIndex + 1] };
    }

    const coordsMatch = url.href.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (coordsMatch) {
        return { textQuery: `${coordsMatch[1]},${coordsMatch[2]}` };
    }

    if (url.hostname.toLowerCase() === 'maps.app.goo.gl') {
        return {
            error: 'Short link detected. Open it once and paste the expanded URL from your browser address bar.',
        };
    }

    return { error: 'Could not extract place details from this URL.' };
}

async function resolvePlaceIdByText(textQuery: string): Promise<string | undefined> {
    const { Place } = (await google.maps.importLibrary(
        'places'
    )) as google.maps.PlacesLibrary;

    const { places } = await Place.searchByText({
        textQuery,
        fields: ['id'],
    });

    if (!places || places.length === 0) {
        return undefined;
    }

    return places[0].id || undefined;
}

async function resolvePlaceIdFromInput() {
    const rawInput = shareUrlInput.value.trim();

    if (!rawInput) {
        placeIdOutput.value = '';
        setStatus('Paste a Google Maps share URL first.', true);
        return;
    }

    shareUrlButton.disabled = true;
    setStatus('Resolving Place ID...');

    try {
        const parsed = parseShareUrl(rawInput);
        if (parsed.error) {
            throw new Error(parsed.error);
        }

        let placeId = parsed.placeId;
        if (!placeId && parsed.textQuery) {
            placeId = await resolvePlaceIdByText(parsed.textQuery);
        }

        if (!placeId) {
            throw new Error('No place was found for this shared URL.');
        }

        placeIdOutput.value = placeId;
        setStatus('Place ID resolved successfully.');
    } catch (error) {
        placeIdOutput.value = '';
        const rawMessage =
            error instanceof Error
                ? error.message
                : 'Unable to resolve Place ID from this URL.';
        const blockedReferer =
            /PERMISSION_DENIED/i.test(rawMessage) &&
            /referer|referrer/i.test(rawMessage);
        const message = blockedReferer
            ? `API key blocked this site. Allow http://localhost:5175/* in your Google Cloud key referrers.`
            : rawMessage;
        setStatus(message, true);
    } finally {
        shareUrlButton.disabled = false;
    }
}

shareUrlButton.addEventListener('click', () => {
    void resolvePlaceIdFromInput();
});

shareUrlInput.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
        event.preventDefault();
        void resolvePlaceIdFromInput();
    }
});

// Warm up the library so the first lookup is faster.
void google.maps.importLibrary('places');
// [END maps_placeid_from_share_link]
