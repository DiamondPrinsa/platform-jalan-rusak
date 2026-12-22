"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
type Coordinate = { latitude: number; longitude: number };
function worldPixel({ latitude, longitude }: Coordinate, zoom: number) {
  const scale = 256 * 2 ** zoom;
  const lat = Math.max(-85.0511, Math.min(85.0511, latitude)) * Math.PI / 180;
  return { x: (longitude + 180) / 360 * scale, y: (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * scale, scale };
}
function fromWorldPixel(x: number, y: number, zoom: number): Coordinate {
  const scale = 256 * 2 ** zoom;
  const longitude = x / scale * 360 - 180;
  const n = Math.PI - 2 * Math.PI * y / scale;
  return { latitude: 180 / Math.PI * Math.atan(Math.sinh(n)), longitude };
}

export function LocationMap({ value, onChange, readOnly = false }: { value: Coordinate | null; onChange?: (value: Coordinate) => void; readOnly?: boolean }) {
  const [center, setCenter] = useState<Coordinate>(value ?? { latitude: -2, longitude: 118 });
  const [zoom, setZoom] = useState(5);
  useEffect(() => { if (value) setCenter(value); }, [value?.latitude, value?.longitude]);
  const world = useMemo(() => worldPixel(center, zoom), [center, zoom]);
  const centerX = Math.floor(world.x / 256);
  const centerY = Math.floor(world.y / 256);
  const tiles = [];
  for (let y = centerY - 2; y <= centerY + 2; y += 1) for (let x = centerX - 2; x <= centerX + 2; x += 1) {
    const max = 2 ** zoom;
    if (y < 0 || y >= max) continue;
    const wrappedX = ((x % max) + max) % max;
    tiles.push({ x, y, src: TILE_URL.replaceAll("{z}", String(zoom)).replaceAll("{x}", String(wrappedX)).replaceAll("{y}", String(y)), left: `calc(50% + ${Math.round(x * 256 - world.x)}px)`, top: `calc(50% + ${Math.round(y * 256 - world.y)}px)` });
  }
  function pick(event: MouseEvent<HTMLDivElement>) {
    if (readOnly || !onChange) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const selected = fromWorldPixel(world.x + event.clientX - bounds.left - bounds.width / 2, world.y + event.clientY - bounds.top - bounds.height / 2, zoom);
    onChange(selected);
    setCenter(selected);
  }

  return <div className={`map-wrap${readOnly ? " map-readonly" : ""}`}><div className="map-canvas" role={readOnly ? "img" : "application"} aria-label={readOnly ? "Peta lokasi laporan" : "Peta interaktif. Ketuk peta untuk memilih titik lokasi."} onClick={pick}>{tiles.map((tile) => <img key={`${tile.x}-${tile.y}`} className="map-tile" src={tile.src} alt="" draggable={false} style={{ left: tile.left, top: tile.top }} />)}{value && <span className="map-marker" style={{ left: `calc(50% + ${Math.round(worldPixel(value, zoom).x - world.x)}px)`, top: `calc(50% + ${Math.round(worldPixel(value, zoom).y - world.y)}px)` }} aria-label="Titik laporan">●</span>}{!readOnly && <span className="map-hint">Ketuk peta untuk memilih atau memindahkan penanda</span>}</div><div className="map-footer"><span>© OpenStreetMap contributors</span>{!readOnly && <span className="map-zoom"><button type="button" aria-label="Perbesar peta" onClick={() => setZoom((current) => Math.min(17, current + 1))}>+</button><button type="button" aria-label="Perkecil peta" onClick={() => setZoom((current) => Math.max(3, current - 1))}>−</button></span>}</div></div>;
}
