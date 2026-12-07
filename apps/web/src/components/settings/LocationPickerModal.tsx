"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useTranslation } from "@/context/LanguageContext";

export interface PickedLocation {
  lat: number;
  lng: number;
  address?: string;
  streetNumber?: string;
  city?: string;
  state?: string;
}

export interface ReverseGeocodedLocation {
  address: string;
  street: string;
  streetNumber: string;
  neighborhood: string;
  city: string;
  state: string;
}

export interface MapBusinessPreview {
  name?: string;
  logoUrl?: string;
  ratingAverage?: number;
  ratingCount?: number;
  description?: string;
  nicheName?: string;
}

interface LocationPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialLat?: number | null;
  initialLng?: number | null;
  initialAddress?: string;
  businessPreview?: MapBusinessPreview;
  onConfirm: (location: PickedLocation) => void;
}

const DEFAULT_CENTER = { lat: 20.6736, lng: -103.344 }; // Guadalajara, MX default fallback

const DARK_GOOGLE_MAP_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#0f172a" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0f172a" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#94a3b8" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#1e293b" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#20c997" }, { lightness: -45 }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#020617" }] },
  { featureType: "poi", elementType: "labels.text.fill", stylers: [{ color: "#64748b" }] },
];

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeImageUrl(url?: string): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  return /^(https?:\/\/|blob:|data:image\/)/i.test(trimmed);
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function buildBusinessCardHtml(
  preview: MapBusinessPreview | undefined,
  addressLabel: string,
  isEn: boolean
): string {
  const name = (preview?.name || "").trim() || (isEn ? "Your business" : "Tu negocio");
  const initial = name.charAt(0).toUpperCase() || "M";
  const safeLogo = isSafeImageUrl(preview?.logoUrl) ? preview?.logoUrl : undefined;
  const ratingCount = typeof preview?.ratingCount === "number" ? preview.ratingCount : 0;
  const ratingAvg = typeof preview?.ratingAverage === "number" ? preview.ratingAverage : 0;
  const ratingLabel =
    ratingCount > 0 && ratingAvg > 0
      ? `★ ${ratingAvg.toFixed(1)} (${ratingCount})`
      : isEn
        ? "★ New"
        : "★ Nuevo";
  const niche = (preview?.nicheName || "").trim();
  const desc = preview?.description ? truncateText(preview.description, 88) : "";
  const cleanAddr = addressLabel.trim();

  const avatarHtml = safeLogo
    ? `<img src="${escapeHtml(safeLogo)}" alt="${escapeHtml(name)}" style="width:32px;height:32px;border-radius:8px;object-fit:cover;border:1px solid rgba(32,201,151,0.45);flex-shrink:0;" />`
    : `<div style="width:32px;height:32px;border-radius:8px;background:rgba(32,201,151,0.18);border:1px solid rgba(32,201,151,0.45);color:#20c997;font-weight:700;font-size:13px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${escapeHtml(initial)}</div>`;

  const nicheHtml = niche
    ? `<span style="display:inline-block;margin-top:4px;padding:2px 7px;border-radius:9999px;background:rgba(32,201,151,0.14);border:1px solid rgba(32,201,151,0.3);color:#5eead4;font-size:10px;font-weight:600;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(niche)}</span>`
    : "";

  const descHtml = desc
    ? `<div style="margin-top:5px;font-size:11px;line-height:1.35;color:#cbd5e1;white-space:normal;">${escapeHtml(desc)}</div>`
    : "";

  const addrHtml = cleanAddr
    ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08);display:flex;align-items:flex-start;gap:5px;font-size:11px;line-height:1.35;color:#94a3b8;white-space:normal;"><span style="width:6px;height:6px;border-radius:9999px;background:#20c997;margin-top:4px;flex-shrink:0;"></span><span>${escapeHtml(cleanAddr)}</span></div>`
    : `<div style="margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08);font-size:10px;color:#64748b;white-space:normal;">${escapeHtml(isEn ? "Tap map to resolve street number" : "Haz clic en el mapa para obtener dirección y número")}</div>`;

  return `
    <div style="width:236px;padding:10px 12px;background:#0B1018;color:#f8fafc;border-radius:14px;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;">
      <div style="display:flex;align-items:center;gap:8px;">
        ${avatarHtml}
        <div style="min-width:0;flex:1;">
          <div style="font-size:12.5px;font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(name)}</div>
          <div style="font-size:11px;font-weight:600;color:#fbbf24;margin-top:1px;">${escapeHtml(ratingLabel)}</div>
        </div>
      </div>
      ${nicheHtml}
      ${descHtml}
      ${addrHtml}
    </div>
  `;
}

function buildLeafletPinHtml(preview: MapBusinessPreview | undefined): string {
  const name = (preview?.name || "").trim() || "M";
  const initial = name.charAt(0).toUpperCase() || "M";
  const safeLogo = isSafeImageUrl(preview?.logoUrl) ? preview?.logoUrl : undefined;

  const innerHtml = safeLogo
    ? `<img src="${escapeHtml(safeLogo)}" alt="${escapeHtml(name)}" style="width:100%;height:100%;object-fit:cover;border-radius:9999px;display:block;" />`
    : `<span style="color:#20c997;font-weight:800;font-size:15px;font-family:system-ui,-apple-system,sans-serif;line-height:1;">${escapeHtml(initial)}</span>`;

  return `
    <div style="display:flex;flex-direction:column;align-items:center;width:44px;height:52px;">
      <div style="width:40px;height:40px;border-radius:9999px;background:#0B1018;border:3px solid #20c997;box-shadow:0 4px 16px rgba(32,201,151,0.55);overflow:hidden;display:flex;align-items:center;justify-content:center;padding:2px;box-sizing:border-box;">
        <div style="width:100%;height:100%;border-radius:9999px;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#111827;">
          ${innerHtml}
        </div>
      </div>
      <div style="width:0;height:0;margin-top:-1px;border-left:7px solid transparent;border-right:7px solid transparent;border-top:10px solid #20c997;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.6));"></div>
    </div>
  `;
}

function extractHouseNumberFromText(text: string): string {
  const trimmed = (text || "").trim();
  if (!trimmed) return "";

  const explicitHash = trimmed.match(/(?:#|no\.?|núm\.?|num\.?)\s*(\d+[a-zA-Z]?(?:-[a-zA-Z0-9]{1,5}){0,2})/i);
  if (explicitHash?.[1]) return explicitHash[1];

  const firstSegment = trimmed.split(",")[0] || trimmed;
  const cleaned = firstSegment.replace(/\b(?:c\.?\s*p\.?|cp)\s*\d{4,6}\b/gi, "").trim();
  const trailingNum = cleaned.match(/\b(\d{1,5}(?:[a-zA-Z]|-[a-zA-Z0-9]{1,5}){0,2})\b(?!.*\b\d{1,5}\b)/);
  return trailingNum?.[1] || "";
}

function composeAddressWithNumber(info: {
  address: string;
  street: string;
  streetNumber: string;
  neighborhood: string;
}): string {
  const num = info.streetNumber.trim();
  if (info.street) {
    const escapedNum = num.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const hasNumInStreet = num ? new RegExp(`\\b${escapedNum}\\b`, "i").test(info.street) : false;
    const streetLine = hasNumInStreet ? info.street : [info.street, num].filter(Boolean).join(" ");
    return [streetLine, info.neighborhood].filter(Boolean).join(", ");
  }
  const base = info.address.trim();
  if (!base) return num;
  if (!num) return base;
  const escaped = num.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(`\\b${escaped}\\b`, "i").test(base)) {
    return base;
  }
  const [first, ...rest] = base.split(",");
  return [[first.trim(), num].filter(Boolean).join(" "), ...rest.map((s) => s.trim())]
    .filter(Boolean)
    .join(", ");
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<ReverseGeocodedLocation> {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  let base: ReverseGeocodedLocation = {
    address: "",
    street: "",
    streetNumber: "",
    neighborhood: "",
    city: "",
    state: "",
  };

  if (apiKey) {
    try {
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=es&key=${encodeURIComponent(apiKey)}`
      );
      const data = await res.json();
      const results: any[] = Array.isArray(data?.results) ? data.results : [];
      const best =
        results.find(
          (r) =>
            Array.isArray(r?.address_components) &&
            r.address_components.some((c: any) => c.types?.includes("street_number"))
        ) || results[0];
      if (best) {
        const comps: Array<{ long_name: string; types: string[] }> = best.address_components || [];
        const getComp = (type: string) => comps.find((c) => c.types.includes(type))?.long_name || "";
        const street = getComp("route");
        const compNumber = [getComp("street_number"), getComp("subpremise")].filter(Boolean).join(" Int. ");
        const streetNumber = compNumber || extractHouseNumberFromText(best.formatted_address || "");
        const neighborhood = getComp("sublocality_level_1") || getComp("neighborhood");
        const city = getComp("locality") || getComp("administrative_area_level_2");
        const state = getComp("administrative_area_level_1");
        const streetLine = [street, streetNumber].filter(Boolean).join(" ");
        base = {
          address: [streetLine, neighborhood].filter(Boolean).join(", ") || best.formatted_address || "",
          street,
          streetNumber,
          neighborhood,
          city,
          state,
        };
        if (base.streetNumber) {
          return base;
        }
      }
    } catch {
      // Fallback to Nominatim / ArcGIS below
    }
  }

  let nominatimDisplayName = "";
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=es`,
      { headers: { Accept: "application/json" } }
    );
    const data = await res.json();
    const a = data?.address || {};
    nominatimDisplayName = data?.display_name || "";
    const street = base.street || a.road || a.pedestrian || a.residential || a.footway || "";
    const streetNumber =
      base.streetNumber ||
      (a.house_number || "").trim() ||
      extractHouseNumberFromText(nominatimDisplayName);
    const neighborhood = base.neighborhood || a.neighbourhood || a.suburb || a.quarter || "";
    const city = base.city || a.city || a.town || a.village || a.municipality || "";
    const state = base.state || a.state || "";
    base = {
      address:
        composeAddressWithNumber({
          address: base.address || nominatimDisplayName,
          street,
          streetNumber,
          neighborhood,
        }) || nominatimDisplayName,
      street,
      streetNumber,
      neighborhood,
      city,
      state,
    };
  } catch {
    // Fallback to ArcGIS World Geocoder below
  }

  // Fallback to ArcGIS World Geocoder whenever streetNumber or street is still missing
  if (!base.streetNumber || !base.street) {
    try {
      const res = await fetch(
        `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=json&location=${lng},${lat}&langCode=es`,
        { headers: { Accept: "application/json" } }
      );
      const data = await res.json();
      const addr = data?.address;
      if (addr) {
        const arcgisStreet = (addr.Address || "").trim();
        const arcgisNum =
          (addr.AddNum || "").trim() ||
          extractHouseNumberFromText(addr.ShortLabel || addr.Match_addr || arcgisStreet || "");
        const street = base.street || arcgisStreet;
        const streetNumber =
          base.streetNumber || arcgisNum || extractHouseNumberFromText(nominatimDisplayName);
        const neighborhood =
          base.neighborhood || (addr.Neighborhood || addr.District || "").trim();
        const city = base.city || (addr.City || addr.Subregion || "").trim();
        const state = base.state || (addr.Region || "").trim();
        const address =
          composeAddressWithNumber({
            address: base.address || addr.Match_addr || addr.ShortLabel || "",
            street,
            streetNumber,
            neighborhood,
          }) ||
          addr.LongLabel ||
          nominatimDisplayName ||
          "";
        return { address, street, streetNumber, neighborhood, city, state };
      }
    } catch {
      // Return best available base result
    }
  }

  return base;
}

function loadScriptOnce(id: string, src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(id) as HTMLScriptElement | null;
    if (existing) {
      if (existing.dataset.loaded === "true") {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error(`Failed to load ${src}`)), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.id = id;
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.loaded = "true";
      resolve();
    };
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

function loadStylesheetOnce(id: string, href: string): void {
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

export default function LocationPickerModal({
  isOpen,
  onClose,
  initialLat,
  initialLng,
  initialAddress,
  businessPreview,
  onConfirm,
}: LocationPickerModalProps) {
  const { t, language } = useTranslation();
  const isEn = language === 'en';
  const googleApiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const infoWindowRef = useRef<any>(null);
  const mapEngineRef = useRef<"google" | "osm">("osm");
  const businessPreviewRef = useRef<MapBusinessPreview | undefined>(businessPreview);
  businessPreviewRef.current = businessPreview;

  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: typeof initialLat === "number" && !isNaN(initialLat) ? initialLat : DEFAULT_CENTER.lat,
    lng: typeof initialLng === "number" && !isNaN(initialLng) ? initialLng : DEFAULT_CENTER.lng,
  });
  const [resolvedInfo, setResolvedInfo] = useState<ReverseGeocodedLocation>({
    address: initialAddress || "",
    street: "",
    streetNumber: extractHouseNumberFromText(initialAddress || ""),
    neighborhood: "",
    city: "",
    state: "",
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapEngine, setMapEngine] = useState<"google" | "osm">("osm");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const updatePinLabel = (labelText: string) => {
    const clean = labelText.trim();
    const marker = markerRef.current;
    if (!marker) return;

    const cardHtml = buildBusinessCardHtml(businessPreviewRef.current, clean, isEn);

    if (mapEngineRef.current === "google") {
      marker.setTitle?.(businessPreviewRef.current?.name || clean);
      const g = (window as any).google;
      if (g?.maps && mapInstanceRef.current) {
        if (!infoWindowRef.current) {
          infoWindowRef.current = new g.maps.InfoWindow();
        }
        infoWindowRef.current.setContent(cardHtml);
        infoWindowRef.current.open({ anchor: marker, map: mapInstanceRef.current, shouldFocus: false });
      }
    } else if (typeof marker.bindTooltip === "function") {
      marker.unbindTooltip?.();
      marker
        .bindTooltip(cardHtml, {
          permanent: true,
          direction: "top",
          offset: [0, -52],
          className: "maat-business-tooltip",
          opacity: 1,
        })
        .openTooltip();
    }
  };

  useEffect(() => {
    if (!isOpen || !mapReady || !markerRef.current) return;
    if (mapEngineRef.current === "osm") {
      const L = (window as any).L;
      if (L && typeof markerRef.current.setIcon === "function") {
        markerRef.current.setIcon(
          L.divIcon({
            className: "maat-map-pin",
            html: buildLeafletPinHtml(businessPreview),
            iconSize: [44, 52],
            iconAnchor: [22, 50],
          })
        );
      }
    }
    const label = resolvedInfo.street
      ? [resolvedInfo.street, resolvedInfo.streetNumber ? `#${resolvedInfo.streetNumber}` : ""].filter(Boolean).join(" ")
      : resolvedInfo.address;
    updatePinLabel(label);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessPreview, mapReady, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const lat = typeof initialLat === "number" && !isNaN(initialLat) ? initialLat : DEFAULT_CENTER.lat;
    const lng = typeof initialLng === "number" && !isNaN(initialLng) ? initialLng : DEFAULT_CENTER.lng;
    setCoords({ lat, lng });
    setResolvedInfo((prev) => ({
      ...prev,
      address: initialAddress || prev.address,
      streetNumber: extractHouseNumberFromText(initialAddress || "") || prev.streetNumber,
    }));
    setErrorMsg(null);
  }, [isOpen, initialLat, initialLng, initialAddress]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const syncPinPosition = async (
    lat: number,
    lng: number,
    panMap = false,
    fallbackNumber = ""
  ) => {
    setCoords({ lat, lng });
    setErrorMsg(null);

    if (panMap && mapInstanceRef.current) {
      if (mapEngineRef.current === "google") {
        mapInstanceRef.current.panTo({ lat, lng });
        mapInstanceRef.current.setZoom(17);
        markerRef.current?.setPosition({ lat, lng });
      } else {
        mapInstanceRef.current.setView([lat, lng], 17);
        markerRef.current?.setLatLng([lat, lng]);
      }
    }

    setResolvingAddress(true);
    const info = await reverseGeocodeCoords(lat, lng);
    const finalNumber = info.streetNumber || fallbackNumber;
    const merged: ReverseGeocodedLocation = {
      ...info,
      streetNumber: finalNumber,
      address: composeAddressWithNumber({
        address: info.address,
        street: info.street,
        streetNumber: finalNumber,
        neighborhood: info.neighborhood,
      }),
    };
    setResolvedInfo(merged);
    const pinLabel = merged.street
      ? [merged.street, merged.streetNumber ? `#${merged.streetNumber}` : ""].filter(Boolean).join(" ")
      : merged.address;
    if (pinLabel) {
      updatePinLabel(pinLabel);
    } else {
      updatePinLabel("");
    }
    setResolvingAddress(false);
  };

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setMapReady(false);

    const initMap = async () => {
      const container = mapContainerRef.current;
      if (!container) return;

      const startLat = typeof initialLat === "number" && !isNaN(initialLat) ? initialLat : DEFAULT_CENTER.lat;
      const startLng = typeof initialLng === "number" && !isNaN(initialLng) ? initialLng : DEFAULT_CENTER.lng;

      // Engine 1: Google Maps JavaScript API when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is configured
      if (googleApiKey) {
        try {
          await loadScriptOnce(
            "maat-google-maps-sdk",
            `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(googleApiKey)}&language=es`
          );
          const g = (window as any).google;
          if (cancelled || !g?.maps || !mapContainerRef.current) return;

          mapEngineRef.current = "google";
          setMapEngine("google");
          const map = new g.maps.Map(mapContainerRef.current, {
            center: { lat: startLat, lng: startLng },
            zoom: 15,
            styles: DARK_GOOGLE_MAP_STYLE,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: false,
          });

          const marker = new g.maps.Marker({
            position: { lat: startLat, lng: startLng },
            map,
            draggable: true,
            animation: g.maps.Animation.DROP,
          });

          map.addListener("click", (e: any) => {
            const lat = e.latLng.lat();
            const lng = e.latLng.lng();
            marker.setPosition({ lat, lng });
            syncPinPosition(lat, lng, false);
          });

          marker.addListener("click", () => {
            infoWindowRef.current?.open({ anchor: marker, map, shouldFocus: false });
          });

          marker.addListener("dragend", (e: any) => {
            syncPinPosition(e.latLng.lat(), e.latLng.lng(), false);
          });

          mapInstanceRef.current = map;
          markerRef.current = marker;
          setMapReady(true);
          return;
        } catch {
          // Gracefully fall back to Leaflet interactive map below
        }
      }

      // Engine 2: Zero-Key Interactive Leaflet + OpenStreetMap (works out-of-the-box)
      try {
        loadStylesheetOnce(
          "maat-leaflet-css",
          "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
        );
        await loadScriptOnce(
          "maat-leaflet-js",
          "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
        );
        const L = (window as any).L;
        if (cancelled || !L || !mapContainerRef.current) return;

        mapEngineRef.current = "osm";
        setMapEngine("osm");
        if (mapInstanceRef.current && typeof mapInstanceRef.current.remove === "function") {
          mapInstanceRef.current.remove();
        }

        const map = L.map(mapContainerRef.current, {
          center: [startLat, startLng],
          zoom: 15,
          zoomControl: true,
        });

        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap",
          maxZoom: 19,
        }).addTo(map);

        const pinIcon = L.divIcon({
          className: "maat-map-pin",
          html: buildLeafletPinHtml(businessPreviewRef.current),
          iconSize: [44, 52],
          iconAnchor: [22, 50],
        });

        const marker = L.marker([startLat, startLng], { draggable: true, icon: pinIcon }).addTo(map);

        map.on("click", (e: any) => {
          const { lat, lng } = e.latlng;
          marker.setLatLng([lat, lng]);
          syncPinPosition(lat, lng, false);
        });

        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          syncPinPosition(pos.lat, pos.lng, false);
        });

        setTimeout(() => map.invalidateSize(), 250);
        mapInstanceRef.current = map;
        markerRef.current = marker;
        setMapReady(true);
      } catch {
        if (!cancelled) {
          setErrorMsg("No se pudo cargar el mapa interactivo. Verifica tu conexión a internet.");
        }
      }
    };

    initMap();

    return () => {
      cancelled = true;
      if (mapInstanceRef.current && typeof mapInstanceRef.current.remove === "function") {
        mapInstanceRef.current.remove();
      }
      mapInstanceRef.current = null;
      markerRef.current = null;
      infoWindowRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleSearchAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    setErrorMsg(null);
    const queryNumber = extractHouseNumberFromText(q);
    try {
      if (googleApiKey) {
        const res = await fetch(
          `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(q)}&language=es&key=${encodeURIComponent(googleApiKey)}`
        );
        const data = await res.json();
        const first = data?.results?.[0];
        const loc = first?.geometry?.location;
        if (loc) {
          const resultNumber =
            first?.address_components?.find((c: any) => c.types?.includes("street_number"))?.long_name ||
            queryNumber;
          await syncPinPosition(loc.lat, loc.lng, true, resultNumber);
          setSearching(false);
          return;
        }
      }

      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&q=${encodeURIComponent(q)}&accept-language=es`
      );
      const list = await res.json();
      if (Array.isArray(list) && list[0]) {
        const lat = parseFloat(list[0].lat);
        const lng = parseFloat(list[0].lon);
        const resultNumber = list[0]?.address?.house_number || queryNumber;
        await syncPinPosition(lat, lng, true, resultNumber);
      } else {
        setErrorMsg("No se encontró esa dirección. Prueba incluir ciudad o código postal.");
      }
    } catch {
      setErrorMsg("Error al buscar la dirección.");
    } finally {
      setSearching(false);
    }
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setErrorMsg("Tu navegador no soporta geolocalización.");
      return;
    }
    setLocatingGps(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await syncPinPosition(pos.coords.latitude, pos.coords.longitude, true);
        setLocatingGps(false);
      },
      () => {
        setErrorMsg("Permiso de ubicación denegado o no disponible.");
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleStreetNumberChange = (val: string) => {
    const cleanNum = val.slice(0, 24);
    setResolvedInfo((prev) => {
      const nextAddress = composeAddressWithNumber({
        address: prev.address,
        street: prev.street,
        streetNumber: cleanNum,
        neighborhood: prev.neighborhood,
      });
      const pinLabel = prev.street
        ? [prev.street, cleanNum.trim() ? `#${cleanNum.trim()}` : ""].filter(Boolean).join(" ")
        : nextAddress;
      updatePinLabel(pinLabel);
      return {
        ...prev,
        streetNumber: cleanNum,
        address: nextAddress,
      };
    });
  };

  const handleConfirm = () => {
    const finalAddress = composeAddressWithNumber({
      address: resolvedInfo.address,
      street: resolvedInfo.street,
      streetNumber: resolvedInfo.streetNumber,
      neighborhood: resolvedInfo.neighborhood,
    });
    onConfirm({
      lat: Number(coords.lat.toFixed(6)),
      lng: Number(coords.lng.toFixed(6)),
      address: finalAddress || undefined,
      streetNumber: resolvedInfo.streetNumber.trim() || undefined,
      city: resolvedInfo.city || undefined,
      state: resolvedInfo.state || undefined,
    });
    onClose();
  };

  return (
    <>
      <style>{`
        .maat-map-pin {
          background: transparent !important;
          border: none !important;
        }
        .maat-business-tooltip.leaflet-tooltip {
          background: #0B1018 !important;
          border: 1px solid rgba(32, 201, 151, 0.4) !important;
          border-radius: 14px !important;
          padding: 0 !important;
          box-shadow: 0 16px 36px rgba(0, 0, 0, 0.65) !important;
          color: #f8fafc !important;
        }
        .maat-business-tooltip.leaflet-tooltip-top::before {
          border-top-color: rgba(32, 201, 151, 0.55) !important;
        }
      `}</style>
      <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="location-picker-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
            className="relative w-full max-w-3xl bg-[#0B1018]/95 glass-panel neon-border rounded-3xl overflow-hidden shadow-[0_25px_80px_rgba(0,0,0,0.85)] flex flex-col max-h-[92vh]"
          >
            {/* Header */}
            <div className="p-5 border-b border-white/10 flex items-center justify-between gap-3">
              <div>
                <h2 id="location-picker-title" className="text-lg sm:text-xl font-heading font-bold text-foreground">
                  {isEn ? "Pin Location on Map" : "Colocar puntero en el mapa"}
                </h2>
                <p className="text-xs text-text-secondary mt-0.5">
                  {isEn
                    ? "Click or drag the green marker over your business's exact location."
                    : "Haz clic o arrastra el marcador verde sobre la ubicación exacta de tu negocio."}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={isEn ? "Close map picker" : "Cerrar selector de mapa"}
                className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-text-secondary hover:text-foreground flex items-center justify-center cursor-pointer"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Search & GPS Bar */}
            <div className="p-4 border-b border-white/5 flex flex-col sm:flex-row gap-2.5">
              <form onSubmit={handleSearchAddress} className="flex-1 flex gap-2">
                <div className="relative flex-1">
                  <svg
                    className="w-4 h-4 text-text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={isEn ? "Search street, neighborhood, or city..." : "Buscar calle, colonia o ciudad..."}
                    className="w-full h-11 bg-input/70 border border-white/10 rounded-xl pl-9 pr-3 text-sm text-foreground placeholder:text-text-secondary/60 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="h-11 px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-foreground cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {searching ? (isEn ? "Searching..." : "Buscando...") : (isEn ? "Search" : "Buscar")}
                </button>
              </form>
              <button
                type="button"
                onClick={handleLocateMe}
                disabled={locatingGps}
                className="h-11 px-4 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/35 text-xs font-semibold text-primary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3A8.994 8.994 0 0013 3.06V1h-2v2.06A8.994 8.994 0 003.06 11H1v2h2.06A8.994 8.994 0 0011 20.94V23h2v-2.06A8.994 8.994 0 0020.94 13H23v-2h-2.06z" />
                </svg>
                {locatingGps ? (isEn ? "Locating..." : "Ubicando...") : (isEn ? "My GPS" : "Mi GPS")}
              </button>
            </div>

            {errorMsg && (
              <div className="mx-4 mt-3 px-3.5 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            {/* Map Canvas */}
            <div className="relative w-full h-[320px] sm:h-[380px] bg-[#070B12]">
              <div ref={mapContainerRef} className="w-full h-full z-10" />
              {!mapReady && !errorMsg && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#070B12]/90 z-20">
                  <div className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs text-text-secondary">{isEn ? "Loading interactive map..." : "Cargando mapa interactivo..."}</span>
                </div>
              )}
            </div>

            {/* Footer with Resolved Address, Street Number & Confirm */}
            <div className="p-4 sm:p-5 border-t border-white/10 bg-white/[0.02] flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-primary font-semibold">
                    <span className="w-2 h-2 rounded-full bg-primary" />
                    <span>{resolvingAddress ? (isEn ? "Resolving exact address..." : "Obteniendo dirección exacta...") : (isEn ? "Selected location" : "Ubicación seleccionada")}</span>
                    <span className="text-[10px] text-text-secondary font-normal">
                      ({mapEngine === "google" ? "Google Maps" : (isEn ? "Interactive Map" : "Mapa Interactivo")})
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-foreground break-words">
                    {resolvedInfo.address || (isEn ? "Drag marker or click anywhere on the map" : "Arrastra el marcador o haz clic en el mapa")}
                  </p>
                  {(resolvedInfo.city || resolvedInfo.state) && (
                    <p className="text-[11px] text-text-secondary truncate">
                      {[resolvedInfo.city, resolvedInfo.state].filter(Boolean).join(", ")}
                    </p>
                  )}
                </div>

                <div className="w-full sm:w-36 shrink-0">
                  <label
                    htmlFor="location-picker-street-number"
                    className="block text-[11px] font-medium text-text-secondary mb-1"
                  >
                    {isEn ? "Street number" : "Número ext."}
                  </label>
                  <input
                    id="location-picker-street-number"
                    type="text"
                    value={resolvedInfo.streetNumber}
                    onChange={(e) => handleStreetNumberChange(e.target.value)}
                    placeholder={isEn ? "e.g. 201" : "Ej. 201"}
                    className="w-full min-h-[44px] bg-input/70 border border-white/10 rounded-xl px-3 py-2 text-xs sm:text-sm text-foreground font-mono placeholder:text-text-secondary/60 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5">
                <a
                  href={`https://www.google.com/maps?q=${coords.lat},${coords.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[44px] px-3.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-text-secondary hover:text-foreground inline-flex items-center gap-1.5"
                >
                  {isEn ? "Open in Google Maps" : "Abrir en Google Maps"}
                </a>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="min-h-[44px] px-5 rounded-xl bg-primary text-[#0B0E14] font-bold text-xs sm:text-sm hover:brightness-110 transition-all cursor-pointer shadow-[0_0_20px_rgba(32,201,151,0.3)] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {isEn ? "Confirm Location" : "Confirmar Ubicación"}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
    </>
  );
}
