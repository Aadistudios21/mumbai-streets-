import { useState } from 'react';
import { MapPin, Search, X } from 'lucide-react';
import type { SearchLocationResult } from '../../services/GeocodingService';

interface LocationSearchProps {
  onSearch: (query: string) => SearchLocationResult[];
  onSelectLocation: (result: SearchLocationResult) => void;
}

export function LocationSearch({ onSearch, onSelectLocation }: LocationSearchProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const results = open ? onSearch(query) : [];

  const handleSelect = (item: SearchLocationResult) => {
    onSelectLocation(item);
    setOpen(false);
    setQuery('');
  };

  return (
    <div className="relative pointer-events-auto">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Search Mumbai location"
          className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#0f172a]/92 p-1.5 sm:p-2 lg:px-3 lg:py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors shadow-lg cursor-pointer whitespace-nowrap"
        >
          <Search className="h-4 w-4 lg:h-3.5 lg:w-3.5 text-amber-400" />
          <span className="hidden lg:inline">Search Mumbai / Lat, Lon</span>
        </button>
      ) : (
        <div className="fixed left-3 right-3 top-14 z-30 lg:static lg:w-80 rounded-lg border border-white/15 bg-[#0f172a]/95 shadow-2xl overflow-hidden">
          <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false);
                if (e.key === 'Enter' && results.length > 0) {
                  handleSelect(results[0]);
                }
              }}
              placeholder="Area, station, road or 19.0178, 72.8432"
              className="w-full bg-transparent text-xs text-white placeholder-slate-400 outline-none"
            />
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Close location search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-white/5">
            {results.length === 0 ? (
              <div className="px-3 py-3 text-xs text-slate-400">
                No match in loaded region. Try &ldquo;Dadar&rdquo;, &ldquo;Airport&rdquo;, or coordinates like &ldquo;19.0544, 72.8402&rdquo;.
              </div>
            ) : (
              results.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item)}
                  className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-amber-500/15 transition-colors cursor-pointer"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-white">{item.name}</div>
                    <div className="truncate text-[11px] text-slate-400">
                      {item.subtitle} · {item.lat.toFixed(4)}°, {item.lon.toFixed(4)}°
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
