import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { RawEduPageResponse } from './types';

interface CacheEntry {
  data: RawEduPageResponse;
  timestamp: number;
  isFallback: boolean;
}

let memoryCache: CacheEntry | null = null;

const BASE_URL = process.env.EDUPAGE_BASE_URL || 'https://iilmgn.edupage.org';
const TIMETABLE_NUM = process.env.TIMETABLE_NUM || '37';
const CACHE_TTL_MS = parseInt(process.env.CACHE_TTL_MS || '3600000', 10); // default 1 hour
const CACHE_DIR = path.join(process.cwd(), 'data');
const RUNTIME_CACHE_FILENAME = '.edupage-cache.json';
const RUNTIME_CACHE = path.join(CACHE_DIR, RUNTIME_CACHE_FILENAME);

function isTimetableResponse(value: unknown): value is RawEduPageResponse {
  const tables = (value as RawEduPageResponse | null)?.r?.dbiAccessorRes?.tables;
  if (!Array.isArray(tables)) return false;
  return ['periods', 'days', 'classrooms', 'classes', 'lessons', 'cards'].every((id) =>
    tables.some((table) => table?.id === id && Array.isArray(table.data_rows)
      && (id !== 'periods' && id !== 'days' || table.data_rows.length > 0)),
  );
}

function getFallbackFilePath(): string {
  return path.join(process.cwd(), 'data', 'fallback-timetable.json');
}

function loadFallbackData(): RawEduPageResponse {
  const filePath = getFallbackFilePath();
  if (fs.existsSync(filePath)) {
    const data: unknown = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (isTimetableResponse(data)) return data;
    throw new Error('Fallback timetable data is invalid.');
  }
  throw new Error('Fallback timetable data not found on disk.');
}

function saveCacheToDisk(data: RawEduPageResponse) {
  const temporaryPath = `${RUNTIME_CACHE}.${randomUUID()}.tmp`;
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(temporaryPath, JSON.stringify(data));
    fs.renameSync(temporaryPath, RUNTIME_CACHE);
  } catch (err) {
    console.error('Failed to save timetable to disk cache:', err);
    try {
      fs.rmSync(temporaryPath, { force: true });
    } catch (cleanupError) {
      console.error('Failed to clean up the temporary timetable cache:', cleanupError);
    }
  }
}

function loadDiskCache(): CacheEntry | null {
  for (const filename of [RUNTIME_CACHE_FILENAME, 'live-cache.json']) {
    const filePath = path.join(process.cwd(), 'data', filename);
    if (!fs.existsSync(filePath)) continue;
    try {
      const stats = fs.statSync(filePath);
      const data: unknown = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (!isTimetableResponse(data)) continue;
      return {
        data,
        timestamp: stats.mtimeMs,
        isFallback: filename !== RUNTIME_CACHE_FILENAME,
      };
    } catch (err) {
      console.error('Error reading disk cache:', err);
    }
  }
  return null;
}

function initMemoryCacheFromDisk(): void {
  const disk = loadDiskCache();
  if (disk) {
    memoryCache = disk;
    return;
  }

  try {
    const fallback = loadFallbackData();
    memoryCache = {
      data: fallback,
      timestamp: fs.statSync(getFallbackFilePath()).mtimeMs,
      isFallback: true,
    };
  } catch (err) {
    console.error('Failed to initialize fallback timetable cache:', err);
  }
}

// In-flight promise deduplication to prevent concurrent fetches to EduPage
let inflightFetch: Promise<{ data: RawEduPageResponse; isFallback: boolean; timestamp: number }> | null = null;

async function doLiveFetch(): Promise<{ data: RawEduPageResponse; isFallback: boolean; timestamp: number }> {
  try {
    // 1. Obtain anonymous session cookie from EduPage
    const getRes = await fetch(`${BASE_URL}/timetable/`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(10000), // 10s timeout
    });

    if (!getRes.ok) {
      throw new Error(`EduPage homepage responded with status ${getRes.status}`);
    }

    const setCookies = (getRes.headers as any).getSetCookie ? (getRes.headers as any).getSetCookie() : [getRes.headers.get('set-cookie')].filter(Boolean);
    const cookieHeader = setCookies.map((c: string) => c.split(';')[0]).join('; ');

    // 2. Fetch regular timetable database
    const postRes = await fetch(`${BASE_URL}/timetable/server/regulartt.js?__func=regularttGetData`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': cookieHeader,
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': `${BASE_URL}/timetable/`,
      },
      body: JSON.stringify({
        __args: [null, TIMETABLE_NUM],
        __gsh: '00000000',
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!postRes.ok) {
      throw new Error(`EduPage timetable endpoint responded with status ${postRes.status}`);
    }

    const json: unknown = await postRes.json();
    if (!isTimetableResponse(json)) {
      throw new Error('EduPage response did not contain expected dbiAccessorRes.tables');
    }

    // Success! Update memory and disk cache
    memoryCache = {
      data: json,
      timestamp: Date.now(),
      isFallback: false,
    };
    saveCacheToDisk(json);

    return {
      data: memoryCache.data,
      isFallback: false,
      timestamp: memoryCache.timestamp,
    };
  } catch (error) {
    console.warn('EduPage live fetch failed, falling back to cached snapshot:', (error as Error).message);

    // Try disk cache first, then fallback file
    if (!memoryCache) {
      initMemoryCacheFromDisk();
    }

    if (memoryCache) {
      memoryCache = { ...memoryCache, isFallback: true };
      return memoryCache;
    }

    const fallback = loadFallbackData();
    memoryCache = {
      data: fallback,
      timestamp: fs.statSync(getFallbackFilePath()).mtimeMs,
      isFallback: true,
    };

    return {
      data: fallback,
      isFallback: true,
      timestamp: memoryCache.timestamp,
    };
  }
}

// Cooldown tracking to protect EduPage server from being hit too frequently
let lastFetchAttempt = 0;
const MIN_FETCH_COOLDOWN_MS = 5 * 60 * 1000; // 5 minute cooldown between live network attempts

function getOrStartInflightFetch(): Promise<{ data: RawEduPageResponse; isFallback: boolean; timestamp: number }> {
  if (inflightFetch) {
    return inflightFetch;
  }

  lastFetchAttempt = Date.now();
  inflightFetch = doLiveFetch().finally(() => {
    inflightFetch = null;
  });

  return inflightFetch;
}

export async function fetchTimetable(forceRefresh = false): Promise<{ data: RawEduPageResponse; isFallback: boolean; timestamp: number }> {
  const now = Date.now();

  // Initialize memory cache immediately from disk or fallback on first call
  if (!memoryCache) {
    initMemoryCacheFromDisk();
  }

  // If forceRefresh requested, execute deduplicated live network fetch
  if (forceRefresh) {
    return getOrStartInflightFetch();
  }

  // If cached data is available
  if (memoryCache) {
    const isExpired = now - memoryCache.timestamp >= CACHE_TTL_MS;
    const canAttemptBackgroundFetch = now - lastFetchAttempt >= MIN_FETCH_COOLDOWN_MS;

    if ((isExpired || memoryCache.isFallback) && canAttemptBackgroundFetch && !inflightFetch) {
      // Trigger safe non-blocking background revalidation with cooldown
      getOrStartInflightFetch().catch((err) => {
        console.warn('Background timetable revalidation failed:', (err as Error).message);
      });
    }

    // Return instant cached data without blocking the user
    return {
      data: memoryCache.data,
      isFallback: memoryCache.isFallback || isExpired,
      timestamp: memoryCache.timestamp,
    };
  }

  // Fallback if cache could not be initialized from disk
  return getOrStartInflightFetch();
}
