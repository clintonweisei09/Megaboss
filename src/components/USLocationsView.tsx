import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MapPin, Plus, Search, Trash2, Compass, RotateCcw } from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { US_STATES, getCitiesByState, getStateByCode } from '../data/usLocations.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import type {
  Advertisement,
  AdvertisementLocation,
  EnvironmentMode,
} from '../types/megamanager.ts';

interface USLocationsViewProps {
  mapsApiKey: string;
  locations: AdvertisementLocation[];
  advertisements: Advertisement[];
  onAssignLocation: (
    payload: Omit<AdvertisementLocation, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onDeleteLocation: (id: string) => Promise<void>;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

function reportIfQuotaError(err: unknown) {
  const text = String(err instanceof Error ? err.message : err || '');
  if (
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('429') ||
    text.includes('Quota')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: text }));
  }
}

interface PlaceAddressComponent {
  types: string[];
  longText?: string;
  shortText?: string;
}

interface PlaceDetailsResult {
  displayName?: string;
  formattedAddress?: string;
  location?: { lat: () => number; lng: () => number };
  addressComponents?: PlaceAddressComponent[];
  fetchFields: (opts: { fields: string[] }) => Promise<void>;
}

interface AutocompleteSuggestionItem {
  placePrediction?: {
    text: { text: string };
    toPlace: () => PlaceDetailsResult;
  };
}

interface PlacesLibraryLike {
  AutocompleteSessionToken: new () => unknown;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions: (req: {
      input: string;
      includedRegionCodes?: string[];
      sessionToken?: unknown;
    }) => Promise<{ suggestions?: AutocompleteSuggestionItem[] }>;
  };
}

interface PlacesAutocompleteProps {
  onSelectCity: (city: string, stateCode: string, zipCode: string, lat: number, lng: number) => void;
}

function USPlacesAutocomplete({ onSelectCity }: PlacesAutocompleteProps) {
  const placesLib = useMapsLibrary('places') as unknown as PlacesLibraryLike | null;
  const sessionTokenRef = useRef<unknown>(null);
  const [queryText, setQueryText] = useState('');
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestionItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!placesLib) return;
    const trimmed = queryText.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }

    const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new AutocompleteSessionToken();
    }

    let cancelled = false;
    setLoading(true);
    AutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: trimmed,
      includedRegionCodes: ['us'],
      sessionToken: sessionTokenRef.current,
    })
      .then((res: { suggestions?: AutocompleteSuggestionItem[] }) => {
        if (!cancelled) {
          setSuggestions(res.suggestions || []);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoading(false);
        reportIfQuotaError(err);
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, queryText]);

  const handleChoose = useCallback(
    async (suggestion: AutocompleteSuggestionItem) => {
      if (!suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'addressComponents'],
        });

        const components = place.addressComponents || [];
        const getComp = (type: string) =>
          components.find((c: PlaceAddressComponent) => c.types.includes(type));

        const city =
          getComp('locality')?.longText ||
          getComp('sublocality')?.longText ||
          place.displayName ||
          'New York City';
        const stateCode = getComp('administrative_area_level_1')?.shortText || 'NY';
        const zipCode = getComp('postal_code')?.shortText || '10001';
        const lat = place.location?.lat() ?? 39.8283;
        const lng = place.location?.lng() ?? -98.5795;

        onSelectCity(city, stateCode, zipCode, lat, lng);
        setQueryText('');
        sessionTokenRef.current = null;
        setSuggestions([]);
      } catch (err) {
        reportIfQuotaError(err);
      }
    },
    [onSelectCity]
  );

  return (
    <div className="relative">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder="Search any US city or ZIP via Places API..."
          className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
        />
      </div>
      {(loading || suggestions.length > 0) && (
        <div className="absolute z-30 mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-lg max-h-56 overflow-y-auto">
          {loading ? (
            <p className="px-3 py-2 text-xs text-slate-500">Searching US locations...</p>
          ) : (
            suggestions.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => void handleChoose(s)}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {s.placePrediction?.text.text}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

interface LocationPinMarkerProps {
  loc: AdvertisementLocation;
  isSelected: boolean;
  onSelect: () => void;
  onClose: () => void;
}

function LocationPinMarker({ loc, isSelected, onSelect, onClose }: LocationPinMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: loc.lat, lng: loc.lng }}
        onClick={onSelect}
        title={`${loc.campaignName} (${loc.city}, ${loc.stateCode})`}
      >
        <Pin
          background={loc.status === 'ACTIVE' ? '#2563EB' : '#64748B'}
          borderColor="#FFFFFF"
          glyphColor="#FFFFFF"
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={240}>
          <div className="text-slate-900 space-y-1 p-1">
            <p className="font-semibold text-xs">{loc.campaignName}</p>
            <p className="text-xs text-slate-600">
              {loc.city}, {loc.stateName} {loc.zipCode}
            </p>
            <p className="text-[11px] font-mono text-blue-700">{loc.status}</p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function USLocationsView({
  mapsApiKey,
  locations,
  advertisements,
  onAssignLocation,
  onDeleteLocation,
  onNotify,
}: USLocationsViewProps) {
  const [selectedStateCode, setSelectedStateCode] = useState('NY');
  const [selectedCityName, setSelectedCityName] = useState('New York City');
  const [zipCode, setZipCode] = useState('10019');
  const [lat, setLat] = useState(40.7128);
  const [lng, setLng] = useState(-74.006);
  const [adId, setAdId] = useState(advertisements[0]?.id || '');
  const [campaignName, setCampaignName] = useState('');
  const [environment, setEnvironment] = useState<EnvironmentMode>('production');
  const [saving, setSaving] = useState(false);

  const [stateFilter, setStateFilter] = useState('ALL');
  const [activeMarkerId, setActiveMarkerId] = useState<string | null>(null);

  const stateCities = useMemo(() => getCitiesByState(selectedStateCode), [selectedStateCode]);

  const filteredLocations = useMemo(() => {
    if (stateFilter === 'ALL') return locations;
    return locations.filter((l) => l.stateCode === stateFilter);
  }, [locations, stateFilter]);

  const handleStateChange = (code: string) => {
    setSelectedStateCode(code);
    const cities = getCitiesByState(code);
    if (cities.length > 0) {
      setSelectedCityName(cities[0].name);
      setZipCode(cities[0].zipCodes[0] || '10001');
      setLat(cities[0].lat);
      setLng(cities[0].lng);
    } else {
      const st = getStateByCode(code);
      if (st) {
        setLat(st.lat);
        setLng(st.lng);
      }
    }
  };

  const handleCityChange = (cityName: string) => {
    setSelectedCityName(cityName);
    const city = stateCities.find((c) => c.name === cityName);
    if (city) {
      setZipCode(city.zipCodes[0] || zipCode);
      setLat(city.lat);
      setLng(city.lng);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ad = advertisements.find((a) => a.id === adId) || advertisements[0];
    if (!ad) {
      onNotify('Advertisement Required', 'Create an advertisement draft first to assign a market.', 'warning');
      return;
    }
    const finalCampaignName = (campaignName.trim() || `${selectedCityName} ${ad.category}`).slice(0, 120);
    const cleanZip = zipCode.trim();
    if (finalCampaignName.length < 2) {
      onNotify('Campaign Label Too Short', 'Campaign label must be at least 2 characters.', 'warning');
      return;
    }
    if (cleanZip.length < 5 || cleanZip.length > 10) {
      onNotify('Invalid ZIP Code', 'US ZIP code must be 5 to 10 characters.', 'warning');
      return;
    }
    const st = getStateByCode(selectedStateCode);
    setSaving(true);
    try {
      await onAssignLocation({
        campaignName: finalCampaignName,
        adId: ad.id,
        accountId: ad.accountId,
        stateCode: selectedStateCode.toUpperCase().slice(0, 2),
        stateName: (st?.name || selectedStateCode).slice(0, 60),
        city: selectedCityName.trim().slice(0, 80),
        zipCode: cleanZip,
        lat,
        lng,
        status: 'ACTIVE',
        environment,
      });
      setCampaignName('');
      onNotify('Location Assigned', `Added ${selectedCityName}, ${selectedStateCode} targeting.`, 'success');
    } catch (err) {
      onNotify('Assignment Failed', err instanceof Error ? err.message : 'Unable to assign US market.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const stateCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const loc of locations) {
      counts[loc.stateCode] = (counts[loc.stateCode] || 0) + 1;
    }
    return counts;
  }, [locations]);

  const mapContent = (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      {/* Map & Search Column */}
      <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              US Market Targeting Map (50 States + DC)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Inspect active campaign pins and search US cities or ZIP codes.
            </p>
          </div>
          {mapsApiKey && (
            <div className="w-full sm:w-72">
              <USPlacesAutocomplete
                onSelectCity={(city, stCode, zip, pLat, pLng) => {
                  setSelectedStateCode(stCode);
                  setSelectedCityName(city);
                  setZipCode(zip);
                  setLat(pLat);
                  setLng(pLng);
                  onNotify('Place Selected', `${city}, ${stCode} ${zip}`, 'info');
                }}
              />
            </div>
          )}
        </div>

        {mapsApiKey ? (
          <div className="h-[420px] w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={{ lat: 39.8283, lng: -98.5795 }}
              defaultZoom={4}
              gestureHandling="greedy"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              className="w-full h-full"
            >
              {filteredLocations.map((loc) => (
                <LocationPinMarker
                  key={loc.id}
                  loc={loc}
                  isSelected={activeMarkerId === loc.id}
                  onSelect={() => setActiveMarkerId(loc.id)}
                  onClose={() => setActiveMarkerId(null)}
                />
              ))}
              <AdvancedMarker position={{ lat, lng }} title={`Selected: ${selectedCityName}, ${selectedStateCode}`}>
                <Pin background="#10B981" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
              </AdvancedMarker>
            </GoogleMap>
          </div>
        ) : (
          <div className="h-[420px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-5 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <Compass className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span className="text-xs font-medium">
                  US Directory Coverage Grid (50 States + DC · Interactive Map displays when Maps key is injected at runtime)
                </span>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {lat.toFixed(4)}, {lng.toFixed(4)}
              </span>
            </div>

            <div className="grid grid-cols-6 sm:grid-cols-9 md:grid-cols-11 gap-1.5 my-4 overflow-y-auto">
              {US_STATES.map((s) => {
                const count = stateCounts[s.code] || 0;
                const active = s.code === selectedStateCode;
                return (
                  <button
                    key={s.code}
                    type="button"
                    onClick={() => handleStateChange(s.code)}
                    className={`p-2 rounded-lg border text-center transition-colors cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : count > 0
                        ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 text-slate-800 dark:text-slate-200'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900'
                    }`}
                    title={`${s.name}: ${count} active campaign locations`}
                  >
                    <p className="text-xs font-mono font-semibold">{s.code}</p>
                    <p className="text-[10px] tabular-nums text-slate-500 dark:text-slate-400">{count}</p>
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Selected focus: <span className="font-medium text-slate-800 dark:text-slate-200">{selectedCityName}, {selectedStateCode} {zipCode}</span>
            </p>
          </div>
        )}
      </div>

      {/* Assign Campaign Location Form */}
      <form
        onSubmit={handleAssignSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit"
      >
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Assign US Target Market
          </h3>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Advertisement
          </label>
          <select
            value={adId || advertisements[0]?.id || ''}
            onChange={(e) => setAdId(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            {advertisements.length === 0 ? (
              <option value="">No advertisements yet</option>
            ) : (
              advertisements.map((ad) => (
                <option key={ad.id} value={ad.id}>
                  {ad.accountCode} — {ad.title.slice(0, 36)}
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Campaign Label
          </label>
          <input
            type="text"
            minLength={2}
            maxLength={120}
            value={campaignName}
            onChange={(e) => setCampaignName(e.target.value)}
            placeholder={`${selectedCityName} Metro Campaign`}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            US State (All 50 + DC)
          </label>
          <select
            value={selectedStateCode}
            onChange={(e) => handleStateChange(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            {US_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              City
            </label>
            <select
              value={selectedCityName}
              onChange={(e) => handleCityChange(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {stateCities.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
              {!stateCities.some((c) => c.name === selectedCityName) && (
                <option value={selectedCityName}>{selectedCityName}</option>
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              ZIP Code
            </label>
            <input
              type="text"
              required
              minLength={5}
              maxLength={10}
              value={zipCode}
              onChange={(e) => setZipCode(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Environment Scope
          </label>
          <select
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as EnvironmentMode)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="production">Production</option>
            <option value="demo_sandbox">Demo Sandbox</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={saving || advertisements.length === 0}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{saving ? 'Assigning...' : 'Assign Target Location'}</span>
        </button>
      </form>
    </div>
  );

  const coveredStatesCount = useMemo(() => Object.keys(stateCounts).length, [stateCounts]);
  const topState = useMemo(() => {
    const entries = Object.entries(stateCounts).sort((a, b) => b[1] - a[1]);
    return entries[0] ? `${entries[0][0]} (${entries[0][1]})` : '—';
  }, [stateCounts]);

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Geography · US Markets"
        title="US Location Targeting & Market Reporting"
        description="Assign authorized advertisements across all 50 US states + DC with interactive map pins, Places city/ZIP search, and regional market coverage analytics."
        icon={MapPin}
        stats={[
          {
            label: 'Assigned Markets',
            value: locations.length,
            hint: 'Click to view all states',
            active: stateFilter === 'ALL',
            onClick: () => setStateFilter('ALL'),
          },
          {
            label: 'US States Covered',
            value: `${coveredStatesCount} / 51`,
            hint: 'States + DC directory',
            tone: 'blue',
          },
          {
            label: 'Top Active Market',
            value: topState,
            hint: 'Highest campaign density',
            tone: 'emerald',
          },
          {
            label: 'Google Maps Engine',
            value: mapsApiKey ? 'Interactive' : 'Grid Mode',
            hint: mapsApiKey ? 'Places API active' : '50-state grid active',
          },
        ]}
        actions={[
          {
            label: 'Reset State Filter',
            icon: RotateCcw,
            onClick: () => setStateFilter('ALL'),
          },
          {
            label: `Focus ${selectedStateCode}`,
            icon: Compass,
            onClick: () => setStateFilter(selectedStateCode),
            variant: 'primary',
          },
        ]}
        steps={[
          {
            step: '01',
            title: 'Select US Market',
            description: 'Use Google Places search or the 50-state + DC selector to choose a target city and ZIP code.',
          },
          {
            step: '02',
            title: 'Bind Advertisement',
            description: 'Attach the target city/ZIP zone to an authorized advertisement campaign.',
          },
          {
            step: '03',
            title: 'Monitor Coverage',
            description: 'Inspect interactive map pins and filter market assignments by state in the table below.',
          },
        ]}
      />

      {mapsApiKey ? (
        <APIProvider apiKey={mapsApiKey} language="en" region="US" libraries={['places', 'marker']}>
          {mapContent}
        </APIProvider>
      ) : (
        mapContent
      )}

      {/* Campaign Location Reporting Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Campaign Location Reporting ({filteredLocations.length})
          </h3>
          <select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All US States</option>
            {US_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 px-3">Campaign</th>
                <th className="py-2.5 px-3">State</th>
                <th className="py-2.5 px-3">City & ZIP</th>
                <th className="py-2.5 px-3">Coordinates</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredLocations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No campaign locations assigned yet.
                  </td>
                </tr>
              ) : (
                filteredLocations.map((loc) => (
                  <tr key={loc.id}>
                    <td className={`py-2.5 px-3 ${DISPLAY_COLORS.category}`}>
                      {loc.campaignName}
                    </td>
                    <td className={`py-2.5 px-3 ${DISPLAY_COLORS.location}`}>
                      {loc.stateCode} — {loc.stateName}
                    </td>
                    <td className={`py-2.5 px-3 ${DISPLAY_COLORS.location}`}>
                      {loc.city} <span className="font-mono text-xs">{loc.zipCode}</span>
                    </td>
                    <td className={`py-2.5 px-3 text-xs ${DISPLAY_COLORS.timestamp}`}>
                      {loc.lat.toFixed(4)}, {loc.lng.toFixed(4)}
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusLabel status={loc.status} />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => void onDeleteLocation(loc.id)}
                        className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        title="Remove location"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
