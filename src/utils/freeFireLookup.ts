export interface FreeFirePlayerInfo {
  uid: string;
  name: string;
  region?: string;
  regionName?: string;
  regionFlag?: string;
  level?: number;
  likes?: number;
  brTier?: string;
  brPoints?: number;
  csTier?: string;
  csPoints?: number;
  guildName?: string;
  guildLevel?: number;
  guildMembers?: number;
  guildCapacity?: number;
  honorScore?: number;
  signature?: string;
  createdAt?: string;
  lastLogin?: string;
  releaseVersion?: string;
  accountAgeYears?: number;
  daysOld?: number;
}

const FREE_FIRE_LOOKUP_API = 'https://auraffxserverinfocheckerapi.onrender.com/api/player';
const LOOKUP_TIMEOUT_MS = 25000;

function cleanText(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed.toLowerCase() === 'none' || trimmed.toLowerCase() === 'null') {
    return undefined;
  }
  return trimmed;
}

function cleanNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const num = Number(val);
    if (Number.isFinite(num)) return num;
  }
  return undefined;
}

function formatShortDate(raw: unknown): string | undefined {
  const str = cleanText(raw);
  if (!str) return undefined;
  // Normalize "2024-01-03 06:16 UTC" -> ISO-like string for Date parsing
  const isoCandidate = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s*UTC$/i.test(str)
    ? str.replace(/\s+UTC$/i, 'Z').replace(' ', 'T')
    : str;
  const parsed = new Date(isoCandidate);
  if (!Number.isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(parsed);
  }
  return str;
}

export async function lookupFreeFirePlayer(
  rawUid: string,
  signal?: AbortSignal
): Promise<FreeFirePlayerInfo> {
  const cleanUid = rawUid.replace(/\s+/g, '');
  if (!cleanUid) {
    throw new Error('Please enter your Player UID first.');
  }
  if (!/^\d{8,11}$/.test(cleanUid)) {
    throw new Error('Invalid UID. Free Fire UIDs are 8 to 11 digits.');
  }

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, LOOKUP_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const resp = await fetch(
      `${FREE_FIRE_LOOKUP_API}?uid=${encodeURIComponent(cleanUid)}`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      }
    );

    let json: Record<string, unknown> | null = null;
    try {
      json = (await resp.json()) as Record<string, unknown>;
    } catch {
      json = null;
    }

    if (!resp.ok || json?.success === false) {
      const apiErr =
        cleanText(json?.error) ||
        cleanText((json?.player as Record<string, unknown> | undefined)?.error);
      throw new Error(apiErr || 'Player not found for this UID.');
    }

    const playerObj = (json?.player as Record<string, unknown> | undefined) || {};
    const brObj =
      (json?.battle_royale as Record<string, unknown> | undefined) ||
      (playerObj.battle_royale as Record<string, unknown> | undefined) ||
      {};
    const csObj =
      (json?.clash_squad as Record<string, unknown> | undefined) ||
      (playerObj.clash_squad as Record<string, unknown> | undefined) ||
      {};
    const guildObj =
      (json?.guild as Record<string, unknown> | undefined) ||
      (playerObj.guild as Record<string, unknown> | undefined) ||
      {};

    const name = cleanText(json?.name) || cleanText(playerObj.name);
    if (!name) {
      throw new Error('No player details returned for this UID.');
    }

    const brTier = cleanText(brObj.tier);
    const csTier = cleanText(csObj.tier);

    return {
      uid: cleanText(json?.uid) || cleanText(playerObj.uid) || cleanUid,
      name,
      region: cleanText(json?.region) || cleanText(playerObj.region),
      regionName: cleanText(json?.region_name) || cleanText(playerObj.region_name),
      regionFlag: cleanText(json?.region_flag) || cleanText(playerObj.region_flag),
      level: cleanNumber(json?.level) ?? cleanNumber(playerObj.level),
      likes: cleanNumber(json?.likes) ?? cleanNumber(playerObj.likes),
      brTier,
      brPoints: cleanNumber(brObj.points) ?? cleanNumber(json?.br_rank_point),
      csTier,
      csPoints: cleanNumber(csObj.points) ?? cleanNumber(json?.cs_points),
      guildName: cleanText(guildObj.name) || cleanText(json?.guild_name),
      guildLevel: cleanNumber(guildObj.level) ?? cleanNumber(json?.guild_level),
      guildMembers: cleanNumber(guildObj.member_count) ?? cleanNumber(json?.guild_members),
      guildCapacity: cleanNumber(guildObj.capacity) ?? cleanNumber(json?.guild_capacity),
      honorScore: cleanNumber(json?.honor_score) ?? cleanNumber(json?.credit_score),
      signature: cleanText(json?.signature) || cleanText(playerObj.signature),
      createdAt: formatShortDate(json?.created_at ?? playerObj.created_at),
      lastLogin: formatShortDate(json?.last_login ?? playerObj.last_login),
      releaseVersion: cleanText(json?.release_version) || cleanText(playerObj.release_version),
      accountAgeYears: cleanNumber(json?.years_old) ?? cleanNumber(playerObj.years_old),
      daysOld: cleanNumber(json?.days_old) ?? cleanNumber(playerObj.days_old),
    };
  } catch (err) {
    if (timedOut) {
      throw new Error('UID check server took too long to respond. Please try again in a few seconds.');
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (err instanceof Error) {
      throw err;
    }
    throw new Error('Could not verify Player UID right now. You can still place your order.');
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}
