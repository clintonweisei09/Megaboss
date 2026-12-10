import { US_STATES, getCitiesByState, getStateByCode } from '../data/usLocations.ts';
import type { AdvertiserAccount, AuthorizedIpRecord } from '../types/megamanager.ts';

export type USCensusRegion = 'Northeast' | 'Midwest' | 'South' | 'West';

export interface USStateTileMeta {
  code: string;
  name: string;
  region: USCensusRegion;
  row: number;
  col: number;
}

export const US_CENSUS_REGIONS: USCensusRegion[] = ['Northeast', 'Midwest', 'South', 'West'];

export const US_STATE_TILE_GRID: USStateTileMeta[] = [
  // Row 0
  { code: 'AK', name: 'Alaska', region: 'West', row: 0, col: 0 },
  { code: 'ME', name: 'Maine', region: 'Northeast', row: 0, col: 11 },
  // Row 1
  { code: 'VT', name: 'Vermont', region: 'Northeast', row: 1, col: 10 },
  { code: 'NH', name: 'New Hampshire', region: 'Northeast', row: 1, col: 11 },
  // Row 2
  { code: 'WA', name: 'Washington', region: 'West', row: 2, col: 0 },
  { code: 'ID', name: 'Idaho', region: 'West', row: 2, col: 1 },
  { code: 'MT', name: 'Montana', region: 'West', row: 2, col: 2 },
  { code: 'ND', name: 'North Dakota', region: 'Midwest', row: 2, col: 3 },
  { code: 'MN', name: 'Minnesota', region: 'Midwest', row: 2, col: 4 },
  { code: 'WI', name: 'Wisconsin', region: 'Midwest', row: 2, col: 5 },
  { code: 'MI', name: 'Michigan', region: 'Midwest', row: 2, col: 7 },
  { code: 'NY', name: 'New York', region: 'Northeast', row: 2, col: 9 },
  { code: 'MA', name: 'Massachusetts', region: 'Northeast', row: 2, col: 10 },
  { code: 'RI', name: 'Rhode Island', region: 'Northeast', row: 2, col: 11 },
  // Row 3
  { code: 'OR', name: 'Oregon', region: 'West', row: 3, col: 0 },
  { code: 'NV', name: 'Nevada', region: 'West', row: 3, col: 1 },
  { code: 'WY', name: 'Wyoming', region: 'West', row: 3, col: 2 },
  { code: 'SD', name: 'South Dakota', region: 'Midwest', row: 3, col: 3 },
  { code: 'IA', name: 'Iowa', region: 'Midwest', row: 3, col: 4 },
  { code: 'IL', name: 'Illinois', region: 'Midwest', row: 3, col: 5 },
  { code: 'IN', name: 'Indiana', region: 'Midwest', row: 3, col: 6 },
  { code: 'OH', name: 'Ohio', region: 'Midwest', row: 3, col: 7 },
  { code: 'PA', name: 'Pennsylvania', region: 'Northeast', row: 3, col: 8 },
  { code: 'NJ', name: 'New Jersey', region: 'Northeast', row: 3, col: 9 },
  { code: 'CT', name: 'Connecticut', region: 'Northeast', row: 3, col: 10 },
  // Row 4
  { code: 'CA', name: 'California', region: 'West', row: 4, col: 0 },
  { code: 'UT', name: 'Utah', region: 'West', row: 4, col: 1 },
  { code: 'CO', name: 'Colorado', region: 'West', row: 4, col: 2 },
  { code: 'NE', name: 'Nebraska', region: 'Midwest', row: 4, col: 3 },
  { code: 'MO', name: 'Missouri', region: 'Midwest', row: 4, col: 4 },
  { code: 'KY', name: 'Kentucky', region: 'South', row: 4, col: 5 },
  { code: 'WV', name: 'West Virginia', region: 'South', row: 4, col: 6 },
  { code: 'VA', name: 'Virginia', region: 'South', row: 4, col: 7 },
  { code: 'MD', name: 'Maryland', region: 'South', row: 4, col: 8 },
  { code: 'DE', name: 'Delaware', region: 'South', row: 4, col: 9 },
  { code: 'DC', name: 'District of Columbia', region: 'South', row: 4, col: 10 },
  // Row 5
  { code: 'AZ', name: 'Arizona', region: 'West', row: 5, col: 1 },
  { code: 'NM', name: 'New Mexico', region: 'West', row: 5, col: 2 },
  { code: 'KS', name: 'Kansas', region: 'Midwest', row: 5, col: 3 },
  { code: 'AR', name: 'Arkansas', region: 'South', row: 5, col: 4 },
  { code: 'TN', name: 'Tennessee', region: 'South', row: 5, col: 5 },
  { code: 'NC', name: 'North Carolina', region: 'South', row: 5, col: 6 },
  { code: 'SC', name: 'South Carolina', region: 'South', row: 5, col: 7 },
  // Row 6
  { code: 'OK', name: 'Oklahoma', region: 'South', row: 6, col: 3 },
  { code: 'LA', name: 'Louisiana', region: 'South', row: 6, col: 4 },
  { code: 'MS', name: 'Mississippi', region: 'South', row: 6, col: 5 },
  { code: 'AL', name: 'Alabama', region: 'South', row: 6, col: 6 },
  { code: 'GA', name: 'Georgia', region: 'South', row: 6, col: 7 },
  // Row 7
  { code: 'HI', name: 'Hawaii', region: 'West', row: 7, col: 0 },
  { code: 'TX', name: 'Texas', region: 'South', row: 7, col: 3 },
  { code: 'FL', name: 'Florida', region: 'South', row: 7, col: 8 },
];

const STATE_TILE_BY_CODE = new Map(US_STATE_TILE_GRID.map((tile) => [tile.code, tile]));

export function getStateRegion(stateCode?: string): USCensusRegion {
  const normalized = (stateCode || '').trim().toUpperCase();
  return STATE_TILE_BY_CODE.get(normalized)?.region ?? 'Northeast';
}

export function resolveUsStateFromLocationText(text?: string): { stateCode: string; city?: string } | null {
  const raw = (text || '').trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();

  // Check exact 2-letter token matches like "Miami, FL" or "TX"
  const tokenMatches = upper.match(/\b[A-Z]{2}\b/g);
  if (tokenMatches) {
    for (const token of tokenMatches) {
      if (STATE_TILE_BY_CODE.has(token)) {
        return { stateCode: token };
      }
    }
  }

  // Check full state names or known cities
  const lower = raw.toLowerCase();
  for (const state of US_STATES) {
    if (lower.includes(state.name.toLowerCase())) {
      return { stateCode: state.code };
    }
    for (const city of state.cities) {
      if (lower.includes(city.name.toLowerCase())) {
        return { stateCode: state.code, city: city.name };
      }
    }
  }
  return null;
}

export interface ProxyMapNode {
  id: string;
  ipRecord: AuthorizedIpRecord;
  ipAddress: string;
  proxyReference?: string;
  proxyLabel: string;
  status: AuthorizedIpRecord['status'];
  connectionStatus: NonNullable<AuthorizedIpRecord['connectionStatus']>;
  residencyStatus: 'US_RESIDENT_VERIFIED' | 'NON_US_BLOCKED';
  stateCode: string;
  stateName: string;
  region: USCensusRegion;
  city: string;
  lat: number;
  lng: number;
  associatedAccountId?: string;
  associatedAccountLabel?: string;
  associatedGmailEmail?: string;
  locationSource: 'ACCOUNT_TARGET' | 'PROXY_LABEL' | 'SESSION_GEO' | 'DEFAULT_US_HUB';
}

export interface RegionalResidencySummary {
  region: USCensusRegion;
  totalProxies: number;
  activeProxies: number;
  revokedOrBlocked: number;
  usVerifiedCount: number;
  nonUsBlockedCount: number;
  statesCovered: string[];
  residencyStatus: 'US_RESIDENT_VERIFIED' | 'NON_US_RESTRICTED' | 'NO_PROXIES';
}

function deterministicCoordOffset(seed: string, index: number): { dLat: number; dLng: number } {
  if (index === 0) return { dLat: 0, dLng: 0 };
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 3600;
  }
  const angle = ((hash + index * 73) % 360) * (Math.PI / 180);
  const radius = 0.14 + (index % 4) * 0.07;
  return {
    dLat: Math.sin(angle) * radius,
    dLng: Math.cos(angle) * radius,
  };
}

export function buildProxyMapNodes(
  authorizedIps: AuthorizedIpRecord[],
  accounts: AdvertiserAccount[],
  options?: {
    clientCountryCode?: string;
    clientLocationLabel?: string;
    clientIp?: string;
  }
): ProxyMapNode[] {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const clientCountry = (options?.clientCountryCode || 'US').trim().toUpperCase();
  const isClientUs = !clientCountry || clientCountry === 'US' || clientCountry === 'LOCAL';
  const sessionGeo = resolveUsStateFromLocationText(options?.clientLocationLabel);
  const coordOccupancy = new Map<string, number>();

  return authorizedIps.map((ip) => {
    const linkedAccount =
      (ip.associatedAccountId ? accountById.get(ip.associatedAccountId) : undefined) ||
      accounts.find(
        (a) =>
          (a.assignedIpId && a.assignedIpId === ip.id) ||
          (a.assignedIpAddress && a.assignedIpAddress.toLowerCase() === ip.ipAddress.toLowerCase())
      );

    let stateCode = '';
    let city = '';
    let locationSource: ProxyMapNode['locationSource'] = 'DEFAULT_US_HUB';

    if (linkedAccount?.primaryState && STATE_TILE_BY_CODE.has(linkedAccount.primaryState.toUpperCase())) {
      stateCode = linkedAccount.primaryState.toUpperCase();
      city = linkedAccount.primaryCity || '';
      locationSource = 'ACCOUNT_TARGET';
    } else {
      const fromLabel = resolveUsStateFromLocationText(`${ip.proxyLabel} ${ip.notes || ''}`);
      if (fromLabel) {
        stateCode = fromLabel.stateCode;
        city = fromLabel.city || '';
        locationSource = 'PROXY_LABEL';
      } else if (sessionGeo && (!options?.clientIp || options.clientIp.toLowerCase() === ip.ipAddress.toLowerCase())) {
        stateCode = sessionGeo.stateCode;
        city = sessionGeo.city || '';
        locationSource = 'SESSION_GEO';
      } else if (sessionGeo) {
        stateCode = sessionGeo.stateCode;
        city = sessionGeo.city || '';
        locationSource = 'SESSION_GEO';
      } else {
        stateCode = 'NY';
        city = 'New York City';
        locationSource = 'DEFAULT_US_HUB';
      }
    }

    const stateMeta = getStateByCode(stateCode) || getStateByCode('NY')!;
    const stateCities = getCitiesByState(stateMeta.code);
    const matchedCity =
      (city && stateCities.find((c) => c.name.toLowerCase() === city.toLowerCase())) || stateCities[0];

    const baseLat = matchedCity?.lat ?? stateMeta.lat;
    const baseLng = matchedCity?.lng ?? stateMeta.lng;
    const occKey = `${stateMeta.code}:${matchedCity?.name || stateMeta.name}`;
    const occIndex = coordOccupancy.get(occKey) ?? 0;
    coordOccupancy.set(occKey, occIndex + 1);
    const { dLat, dLng } = deterministicCoordOffset(ip.ipAddress, occIndex);

    const isNonUsBlocked =
      ip.status === 'BLOCKED' ||
      (!isClientUs && options?.clientIp && options.clientIp.toLowerCase() === ip.ipAddress.toLowerCase());

    return {
      id: ip.id,
      ipRecord: ip,
      ipAddress: ip.ipAddress,
      proxyReference: ip.proxyReference,
      proxyLabel: ip.proxyLabel,
      status: ip.status,
      connectionStatus: ip.connectionStatus || (ip.status === 'ACTIVE' ? 'ONLINE' : 'OFFLINE'),
      residencyStatus: isNonUsBlocked ? 'NON_US_BLOCKED' : 'US_RESIDENT_VERIFIED',
      stateCode: stateMeta.code,
      stateName: stateMeta.name,
      region: getStateRegion(stateMeta.code),
      city: matchedCity?.name || city || stateMeta.name,
      lat: Number((baseLat + dLat).toFixed(5)),
      lng: Number((baseLng + dLng).toFixed(5)),
      associatedAccountId: linkedAccount?.id || ip.associatedAccountId,
      associatedAccountLabel:
        ip.associatedAccountLabel ||
        (linkedAccount ? `${linkedAccount.advertiserName} (${linkedAccount.accountCode})` : undefined),
      associatedGmailEmail: ip.associatedGmailEmail || linkedAccount?.gmailEmail || linkedAccount?.email,
      locationSource,
    };
  });
}

export function summarizeRegionalResidency(
  nodes: ProxyMapNode[],
  clientCountryCode = 'US'
): RegionalResidencySummary[] {
  const isClientUs = !clientCountryCode || clientCountryCode.toUpperCase() === 'US' || clientCountryCode.toUpperCase() === 'LOCAL';

  return US_CENSUS_REGIONS.map((region) => {
    const regionNodes = nodes.filter((n) => n.region === region);
    const activeProxies = regionNodes.filter((n) => n.status === 'ACTIVE').length;
    const revokedOrBlocked = regionNodes.filter((n) => n.status !== 'ACTIVE').length;
    const usVerifiedCount = regionNodes.filter((n) => n.residencyStatus === 'US_RESIDENT_VERIFIED').length;
    const nonUsBlockedCount = regionNodes.filter((n) => n.residencyStatus === 'NON_US_BLOCKED').length;
    const statesCovered = Array.from(new Set(regionNodes.map((n) => n.stateCode))).sort();

    let residencyStatus: RegionalResidencySummary['residencyStatus'] = 'NO_PROXIES';
    if (!isClientUs || nonUsBlockedCount > 0) {
      residencyStatus = regionNodes.length > 0 || !isClientUs ? 'NON_US_RESTRICTED' : 'NO_PROXIES';
    } else if (regionNodes.length > 0) {
      residencyStatus = 'US_RESIDENT_VERIFIED';
    }

    return {
      region,
      totalProxies: regionNodes.length,
      activeProxies,
      revokedOrBlocked,
      usVerifiedCount,
      nonUsBlockedCount,
      statesCovered,
      residencyStatus,
    };
  });
}
