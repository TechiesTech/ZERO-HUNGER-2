import AppError from './appError.js';

const PHOTON_URL = (process.env.PHOTON_URL || 'https://photon.komoot.io').replace(/\/+$/, '');
const USER_AGENT = process.env.GEOCODER_USER_AGENT || 'ZeroHungerBackend/1.0';
const INDIA_BBOX = '68.1,6.7,97.4,35.5'; // minLon,minLat,maxLon,maxLat

// Small in-memory cache so repeated lookups do not hit the free service again
const cache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 500;

const cached = async (key, load) => {
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    const value = await load();
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
    return value;
};

const fetchJson = async (url) => {
    try {
        const response = await fetch(url, {
            signal: AbortSignal.timeout(5000),
            headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en' },
        });
        if (!response.ok) throw new AppError('Geocoding provider request failed', 502);
        return await response.json();
    } catch (error) {
        if (error instanceof AppError) throw error;
        throw new AppError('Geocoding provider is unavailable', 502);
    }
};

const toPoint = (latitude, longitude) => {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
        return null;
    }
    return { latitude: Number(lat.toFixed(6)), longitude: Number(lon.toFixed(6)) };
};

const uniqueParts = (parts) => {
    const seen = new Set();
    return parts
        .map((part) => typeof part === 'string' ? part.trim() : '')
        .filter((part) => {
            const key = part.toLowerCase();
            if (!part || seen.has(key)) return false;
            seen.add(key);
            return true;
        });
};

const text = (value) => typeof value === 'string' ? value.trim() : '';

// Photon "properties" object -> our existing address fields
const photonAddress = (p = {}) => {
    const name = text(p.name);
    const street = text(p.street);
    const streetAddress = [text(p.housenumber), street].filter(Boolean).join(' ');
    const area = uniqueParts([p.neighbourhood, p.locality, p.suburb, p.district]).join(', ');
    const nameIsStreetAddress = name && name.toLowerCase() === streetAddress.toLowerCase();
    return {
        addressLine1: streetAddress || name,
        area,
        landmark: name && !nameIsStreetAddress ? name : '',
        city: p.city || p.town || p.village || p.municipality || p.county || '',
        state: p.state || '',
        pincode: p.postcode || '',
    };
};

const photonLabel = (p = {}) => {
    const name = text(p.name);
    const street = text(p.street);
    return uniqueParts([
        p.housenumber,
        name && name.toLowerCase() !== street.toLowerCase() ? `near ${name}` : '',
        p.street,
        p.neighbourhood,
        p.locality,
        p.suburb,
        p.district,
        p.city || p.town || p.village || p.municipality || p.county,
        [p.state, p.postcode].filter(Boolean).join(' '),
        p.country,
    ]).join(', ');
};

const googleAddress = (result = {}, results = [result]) => {
    const components = Array.isArray(result.address_components) ? result.address_components : [];
    const component = (...types) =>
        components.find(({ types: componentTypes = [] }) =>
            types.some((type) => componentTypes.includes(type))
        )?.long_name || '';
    const landmarkComponent = results
        .flatMap(({ address_components: addressComponents = [] }) => addressComponents)
        .find(({ types: componentTypes = [] }) =>
            componentTypes.includes('point_of_interest') || componentTypes.includes('establishment')
        );
    const landmarkResult = results.find(({ types: resultTypes = [] }) =>
        resultTypes.includes('point_of_interest') || resultTypes.includes('establishment')
    );
    const landmark = landmarkComponent?.long_name
        || landmarkResult?.formatted_address?.split(',')[0]?.trim()
        || '';
    const streetAddress = [component('street_number'), component('route')].filter(Boolean).join(' ');

    return {
        addressLine1: streetAddress || component('premise') || component('establishment'),
        area: uniqueParts([
            component('neighborhood'),
            component('sublocality_level_2'),
            component('sublocality_level_1'),
            component('sublocality'),
        ]).join(', '),
        landmark,
        city: component('locality') || component('postal_town') || component('administrative_area_level_3') || '',
        state: component('administrative_area_level_1'),
        pincode: component('postal_code'),
    };
};

const googleReverseGeocode = async ({ latitude, longitude }) => {
    const apiKey = process.env.GOOGLE_GEOCODING_API_KEY;
    if (!apiKey) throw new AppError('Google Geocoding API key is not configured', 503);

    const params = new URLSearchParams({
        latlng: `${latitude},${longitude}`,
        key: apiKey,
        language: 'en',
        region: 'in',
    });
    const data = await fetchJson(`https://maps.googleapis.com/maps/api/geocode/json?${params}`);
    if (data?.status === 'ZERO_RESULTS') return null;
    if (data?.status !== 'OK') {
        throw new AppError(`Google Geocoding API request failed (${data?.status || 'unknown status'})`, 502);
    }

    const result = data.results?.[0];
    if (!result) return null;
    return { ...googleAddress(result, data.results), formatted: result.formatted_address || '' };
};

// { latitude, longitude } -> address, or null
const reverseGeocode = async ({ latitude, longitude }) => {
    const provider = (process.env.GEOCODER_PROVIDER || 'photon').trim().toLowerCase();
    const key = `rev:${provider}:${Number(latitude).toFixed(6)},${Number(longitude).toFixed(6)}`;
    return cached(key, async () => {
        if (provider === 'google') return googleReverseGeocode({ latitude, longitude });
        if (provider !== 'photon') throw new AppError('GEOCODER_PROVIDER must be "photon" or "google"', 500);

        const params = new URLSearchParams({ lat: String(latitude), lon: String(longitude), lang: 'en' });
        const data = await fetchJson(`${PHOTON_URL}/reverse?${params}`);
        const p = data?.features?.[0]?.properties;
        if (!p) return null;
        return { ...photonAddress(p), formatted: photonLabel(p) };
    });
};

// Address (text or object) -> { latitude, longitude }, or null
const geocodeAddress = async (address) => {
    const query =
        typeof address === 'string'
            ? address.trim()
            : [address?.addressLine1, address?.area, address?.city, address?.state, address?.pincode]
                  .filter(Boolean)
                  .join(', ');
    if (!query) return null;

    return cached(`geo:${query.toLowerCase()}`, async () => {
        const params = new URLSearchParams({ q: query, limit: '1', lang: 'en', bbox: INDIA_BBOX });
        const data = await fetchJson(`${PHOTON_URL}/api/?${params}`);
        const [lon, lat] = data?.features?.[0]?.geometry?.coordinates || [];
        return toPoint(lat, lon);
    });
};

// Suggestions while typing. Returns [] on any failure so typing never shows an error.
const searchAddresses = async (text) => {
    const query = String(text || '').trim();
    if (query.length < 3) return [];

    try {
        return await cached(`sug:${query.toLowerCase()}`, async () => {
            const params = new URLSearchParams({ q: query, limit: '5', lang: 'en', bbox: INDIA_BBOX });
            const data = await fetchJson(`${PHOTON_URL}/api/?${params}`);
            return (data?.features || [])
                .map((feature) => {
                    const p = feature.properties || {};
                    const [lon, lat] = feature.geometry?.coordinates || [];
                    return { point: toPoint(lat, lon), label: photonLabel(p), address: photonAddress(p) };
                })
                .filter((s) => s.point)
                .map(({ point, label, address }) => ({ label, ...point, address }));
        });
    } catch {
        return [];
    }
};

export { reverseGeocode, geocodeAddress, searchAddresses };