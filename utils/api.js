import { Platform } from 'react-native';
// import { EXPO_PUBLIC_API_URL } from '../backend/.env'

// Prefer the production API for web/browser requests because private LAN IPs are often
// unreachable from the browser session. Fall back to the public URL when the local env value
// is a private network address or unavailable.
const DEFAULT_API_URL = 'https://realestate.careeradvancement.in/api';
const envUrl = process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL;

const isPrivateNetworkUrl = (url) => {
    if (!url) return false;
    return /^(https?:\/\/)(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/i.test(url);
};

// its taking default server i.e commented it 
// 
// export const API_BASE_URL = Platform.OS === 'web' && isPrivateNetworkUrl(envUrl)
//     ? DEFAULT_API_URL
//     : envUrl;
export const API_BASE_URL = envUrl;

// Tracks a cache-busting version for server-hosted profile images (which are overwritten
// in place as .../profile.jpg on the backend).
let profileImageVersion = Date.now();

export const getProfileImageVersion = () => profileImageVersion;

export const bumpProfileImageVersion = () => {
    profileImageVersion = Date.now();
    return profileImageVersion;
};

const appendCacheBuster = (url, version) => {
    if (!url || !version) return url;
    if (url.startsWith('file://') || url.startsWith('content://') || url.startsWith('data:')) {
        return url;
    }
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}v=${version}`;
};

/**
 * Resolves a profile/property image URL from the database value.
 * - Strips known server origins from old absolute URLs (fixes APK http:// blocking)
 * - If a relative path, prepends the server base URL (no /api suffix).
 * - If already a full external URL (e.g. unsplash), returns as-is.
 * - Automatically appends a cache-busting query param for `/images_rs/profiles/`
 *   paths (or whenever `options.cacheBust` is passed) so overwritten `profile.jpg`
 *   files refresh immediately in React Native's native image cache.
 */
export const getImageUrl = (dbPath, options = {}) => {
    if (!dbPath) return null;

    if (typeof dbPath === 'string') {
        dbPath = dbPath.trim();
        if (!dbPath) return null;
    }

    // Normalize: strip any known server origins to convert old absolute URLs to relative paths
    // This fixes property images stored as http://host/images_rs/... which Android blocks
    if (typeof dbPath === 'string') {
        dbPath = dbPath
            .replace(/^https?:\/\/realestate\.careeradvancement\.in/, '')
            .replace(/^https?:\/\/72\.61\.225\.120:\d+/, '')
            .replace(/^https?:\/\/localhost:\d+/, '')
            .replace(/^https?:\/\/192\.168\.\d+\.\d+:\d+/, '')
            .replace(/^https?:\/\/10\.\d+\.\d+\.\d+:\d+/, '');
    }

    // If it's a full external URL (e.g. unsplash) or local URI, return as-is
    if (typeof dbPath === 'string' && (
        dbPath.startsWith('http') ||
        dbPath.startsWith('data:') ||
        dbPath.startsWith('file://') ||
        dbPath.startsWith('content://')
    )) {
        return options.cacheBust ? appendCacheBuster(dbPath, options.cacheBust) : dbPath;
    }

    // Ensure we have a clean base URL (no /api trailing)
    const baseUrl = API_BASE_URL.endsWith('/api')
        ? API_BASE_URL.slice(0, -4)
        : API_BASE_URL;

    // Ensure dbPath starts with a slash
    const normalizedPath = dbPath.startsWith('/') ? dbPath : `/${dbPath}`;
    const fullUrl = `${baseUrl}${normalizedPath}`;

    const isProfilePath = normalizedPath.includes('/images_rs/profiles/');
    const version = options.cacheBust ?? (isProfilePath ? profileImageVersion : null);
    return version ? appendCacheBuster(fullUrl, version) : fullUrl;
};

export const DEFAULT_PROPERTY_IMAGE = 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=800';
export const DEFAULT_PROFILE_IMAGE = 'https://www.gravatar.com/avatar/00000000000000000000000000000000?d=mp&f=y';

/**
 * Sends a FormData request via XMLHttpRequest so React Native `{ uri, name, type }`
 * file parts work under Expo SDK 58+ (where global `fetch` uses `expo/fetch`, which
 * rejects React Native `uri` FormData parts).
 */
export const uploadFormData = (url, formData, headers = {}, method = 'POST') => {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(method, url);

        Object.entries(headers || {}).forEach(([key, value]) => {
            if (value !== undefined && value !== null && key.toLowerCase() !== 'content-type') {
                xhr.setRequestHeader(key, String(value));
            }
        });

        xhr.onload = () => {
            const responseText = xhr.responseText || '';
            resolve({
                ok: xhr.status >= 200 && xhr.status < 300,
                status: xhr.status,
                text: async () => responseText,
                json: async () => {
                    try {
                        return responseText ? JSON.parse(responseText) : {};
                    } catch {
                        throw new Error(`Invalid JSON response (status ${xhr.status})`);
                    }
                },
            });
        };

        xhr.onerror = () => {
            reject(new Error('Network request failed during upload'));
        };

        xhr.ontimeout = () => {
            reject(new Error('Upload request timed out'));
        };

        xhr.send(formData);
    });
};

const inferMimeType = (filename, fallback = 'image/jpeg') => {
    const match = /\.(\w+)$/.exec(filename || '');
    if (!match) return fallback;
    const ext = match[1].toLowerCase();
    if (ext === 'pdf') return 'application/pdf';
    if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
    if (ext === 'png' || ext === 'webp' || ext === 'gif' || ext === 'heic' || ext === 'heif') {
        return `image/${ext}`;
    }
    return fallback;
};

/**
 * Builds a multipart FormData payload from an Expo picker asset or local URI
 * and uploads it to the given API endpoint.
 */
export const uploadFile = async (
    endpoint,
    fieldName,
    assetOrUri,
    { token, defaultName = 'upload.jpg', defaultType = 'image/jpeg' } = {}
) => {
    const uri = typeof assetOrUri === 'string' ? assetOrUri : assetOrUri?.uri;
    if (!uri) {
        throw new Error('No file URI provided');
    }

    const name =
        (typeof assetOrUri === 'object' && (assetOrUri.fileName || assetOrUri.name)) ||
        uri.split('/').pop()?.split('?')[0] ||
        defaultName;
    const rawType =
        (typeof assetOrUri === 'object' && assetOrUri.mimeType) ||
        inferMimeType(name, defaultType);
    const mimeType = rawType.toLowerCase() === 'image/jpg' ? 'image/jpeg' : rawType.toLowerCase();

    const formData = new FormData();
    if (Platform.OS === 'web') {
        if (typeof assetOrUri === 'object' && assetOrUri?.file) {
            formData.append(fieldName, assetOrUri.file, name);
        } else {
            const blobRes = await fetch(uri);
            const blob = await blobRes.blob();
            formData.append(fieldName, blob, name);
        }
    } else {
        formData.append(fieldName, {
            uri,
            name,
            type: mimeType,
        });
    }

    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;
    return uploadFormData(url, formData, headers);
};
