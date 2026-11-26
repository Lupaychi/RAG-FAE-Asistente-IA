#!/usr/bin/env python3
"""
Script reproducible para construir archivos JSON particionados por región
de establecimientos públicos en Chile (HU-55, HU-54, PRI-13, ADR-09).

Fuentes oficiales contempladas:
1. Ministerio de Salud (MINSAL) — Capa pública "Establecimientos de Salud" (DEIS / GeoPortal MINSAL)
   Tipos: cesfam, cecosf, sapu, sar, sur, hospital
2. Carabineros de Chile — Listado oficial de comisarías y unidades (CSV/JSON local o URL oficial)
   Tipo: comisaria
3. Policía de Investigaciones (PDI) — Listado oficial de cuarteles (CSV/JSON local o URL oficial)
   Tipo: pdi
4. Oficinas de Protección de Derechos (OPD) — Listado oficial (CSV/JSON local)
   Tipo: opd

REGLA DE INTEGRIDAD:
Este script NUNCA inventa registros. Si una fuente oficial no está accesible en el entorno
o no se entrega un archivo oficial local, genera únicamente la estructura particionada vacía
documentada por región, preservando trazabilidad (fuente + fecha_actualizacion).

Uso:
  python scripts/build_establecimientos.py
  python scripts/build_establecimientos.py --minsal-csv data/fuentes_geo/establecimientos_minsal.csv
  python scripts/build_establecimientos.py --carabineros-csv data/fuentes_geo/comisarias.csv --pdi-csv data/fuentes_geo/pdi.csv
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import re
import unicodedata
import urllib.request
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_OUT_DIR = ROOT_DIR / "frontend" / "public" / "data" / "establecimientos"

# Endpoint público oficial DEIS / MINSAL (GeoPortal / Datos Abiertos)
MINSAL_DEIS_CSV_URLS = [
    "https://repositoriodeis.minsal.cl/DatosAbiertos/Establecimientos_de_Salud/Establecimientos_DEIS_MINSAL.csv",
]

# Las 16 regiones de Chile con sus cajas envolventes aproximadas (solo para inferir región localmente en navegador)
REGIONES_CHILE = [
    {"slug": "arica-y-parinacota", "nombre": "Región de Arica y Parinacota", "lat_min": -19.25, "lat_max": -17.49, "lon_min": -70.45, "lon_max": -68.90},
    {"slug": "tarapaca", "nombre": "Región de Tarapacá", "lat_min": -21.65, "lat_max": -18.90, "lon_min": -70.35, "lon_max": -68.40},
    {"slug": "antofagasta", "nombre": "Región de Antofagasta", "lat_min": -26.10, "lat_max": -20.90, "lon_min": -70.75, "lon_max": -66.95},
    {"slug": "atacama", "nombre": "Región de Atacama", "lat_min": -29.55, "lat_max": -25.25, "lon_min": -71.65, "lon_max": -68.25},
    {"slug": "coquimbo", "nombre": "Región de Coquimbo", "lat_min": -32.30, "lat_max": -29.00, "lon_min": -71.75, "lon_max": -69.80},
    {"slug": "valparaiso", "nombre": "Región de Valparaíso", "lat_min": -33.95, "lat_max": -32.00, "lon_min": -71.90, "lon_max": -69.95},
    {"slug": "metropolitana", "nombre": "Región Metropolitana de Santiago", "lat_min": -34.30, "lat_max": -32.90, "lon_min": -71.75, "lon_max": -69.75},
    {"slug": "ohiggins", "nombre": "Región del Libertador General Bernardo O'Higgins", "lat_min": -35.05, "lat_max": -33.85, "lon_min": -72.10, "lon_max": -70.00},
    {"slug": "maule", "nombre": "Región del Maule", "lat_min": -36.55, "lat_max": -34.65, "lon_min": -72.80, "lon_max": -70.30},
    {"slug": "nuble", "nombre": "Región de Ñuble", "lat_min": -37.25, "lat_max": -36.00, "lon_min": -72.90, "lon_max": -71.00},
    {"slug": "biobio", "nombre": "Región del Biobío", "lat_min": -38.50, "lat_max": -36.40, "lon_min": -73.70, "lon_max": -70.95},
    {"slug": "araucania", "nombre": "Región de La Araucanía", "lat_min": -39.65, "lat_max": -37.55, "lon_min": -73.60, "lon_max": -70.80},
    {"slug": "los-rios", "nombre": "Región de Los Ríos", "lat_min": -40.70, "lat_max": -39.25, "lon_min": -73.75, "lon_max": -71.55},
    {"slug": "los-lagos", "nombre": "Región de Los Lagos", "lat_min": -44.10, "lat_max": -40.20, "lon_min": -74.90, "lon_max": -71.55},
    {"slug": "aysen", "nombre": "Región de Aysén del General Carlos Ibáñez del Campo", "lat_min": -49.30, "lat_max": -43.60, "lon_min": -75.70, "lon_max": -71.10},
    {"slug": "magallanes", "nombre": "Región de Magallanes y de la Antártica Chilena", "lat_min": -56.00, "lat_max": -48.60, "lon_min": -75.70, "lon_max": -66.40},
]

TIPOS_VALIDOS = {"cesfam", "cecosf", "sapu", "sar", "sur", "hospital", "comisaria", "pdi", "opd", "programa_fae", "servicio_proteccion"}


def normalizar_texto(val: str) -> str:
    txt = unicodedata.normalize("NFKD", str(val or "")).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"\s+", " ", txt).strip().lower()


def resolver_slug_region(nombre_region: str, lat: float | None = None, lon: float | None = None) -> str | None:
    norm = normalizar_texto(nombre_region)
    alias = {
        "arica": "arica-y-parinacota",
        "parinacota": "arica-y-parinacota",
        "tarapaca": "tarapaca",
        "antofagasta": "antofagasta",
        "atacama": "atacama",
        "coquimbo": "coquimbo",
        "valparaiso": "valparaiso",
        "metropolitana": "metropolitana",
        "santiago": "metropolitana",
        "higgins": "ohiggins",
        "maule": "maule",
        "nuble": "nuble",
        "biobio": "biobio",
        "bio-bio": "biobio",
        "bio bio": "biobio",
        "araucania": "araucania",
        "los rios": "los-rios",
        "los lagos": "los-lagos",
        "aysen": "aysen",
        "aisen": "aysen",
        "magallanes": "magallanes",
    }
    for k, slug in alias.items():
        if k in norm:
            return slug
    if lat is not None and lon is not None:
        for r in REGIONES_CHILE:
            if r["lat_min"] <= lat <= r["lat_max"] and r["lon_min"] <= lon <= r["lon_max"]:
                return r["slug"]
    return None


def validar_coordenadas_chile(lat: Any, lon: Any) -> tuple[float, float] | None:
    try:
        la = float(str(lat).replace(",", ".").strip())
        lo = float(str(lon).replace(",", ".").strip())
    except (ValueError, TypeError):
        return None
    if not (-56.5 <= la <= -17.3 and -109.6 <= lo <= -66.2):
        return None
    return (round(la, 6), round(lo, 6))


def clasificar_tipo_minsal(raw_tipo: str, raw_nombre: str, certificacion: str = "") -> str | None:
    t = normalizar_texto(raw_tipo)
    n = normalizar_texto(raw_nombre)
    c = normalizar_texto(certificacion)

    # Evitar falsos positivos de tipos no públicos / no pertinentes
    if any(excl in t for excl in ("hospital de dia", "privado", "clinica dental", "laboratorio", "vacunatorio", "dialisis", "cosam", "toma de muestras", "demencia")):
        return None
    if t == "hospital" or (t.startswith("hospital") and "dia" not in t):
        return "hospital"
    if "(sar)" in t or "alta resolutividad" in t:
        return "sar"
    if "(sapu)" in t or "atencion primaria de urgencia" in t:
        return "sapu"
    if "(sur)" in t or "urgencia rural" in t:
        return "sur"
    if "(cecosf)" in t or "comunitario de salud familiar" in t:
        return "cecosf"
    if "(cesfam)" in t or "centro de salud familiar" in t or "centro de salud familiar" in c:
        return "cesfam"
    if not t:
        if "hospital" in n and "dia" not in n:
            return "hospital"
        if re.search(r"\bsar\b", n):
            return "sar"
        if re.search(r"\bsapu\b", n):
            return "sapu"
        if re.search(r"\bcecosf\b", n):
            return "cecosf"
        if re.search(r"\bcesfam\b", n):
            return "cesfam"
    return None


def construir_direccion(norm_row: dict[str, str]) -> str:
    directa = norm_row.get("direccion")
    if directa:
        return directa
    tipo_via = norm_row.get("tipoviaglosa") or norm_row.get("tipo via") or ""
    nombre_via = norm_row.get("nombrevia") or norm_row.get("nombre via") or ""
    numero = norm_row.get("numero") or ""
    if normalizar_texto(tipo_via) in {"sin informacion", "no aplica", "otro"}:
        tipo_via = ""
    if normalizar_texto(nombre_via) in {"sin informacion", "no aplica", "s/n"}:
        nombre_via = ""
    if normalizar_texto(numero) in {"sin informacion", "no aplica", "0"}:
        numero = ""
    # Evitar duplicar "Calle Calle ..." o "Avenida Av. ..."
    if tipo_via and nombre_via and normalizar_texto(nombre_via).startswith(normalizar_texto(tipo_via)):
        tipo_via = ""
    partes = [p for p in (tipo_via, nombre_via, numero) if p]
    return " ".join(partes) if partes else "Dirección por confirmar"


def leer_csv_estandar(
    csv_path: Path,
    tipo_fijo: str | None,
    fuente_url: str,
    fecha_hoy: str,
    verificado_por: str,
) -> list[dict[str, Any]]:
    registros: list[dict[str, Any]] = []
    if not csv_path.exists():
        return registros

    with csv_path.open("r", encoding="utf-8-sig", errors="replace") as fh:
        sample = fh.read(2048)
        fh.seek(0)
        delim = ";" if sample.count(";") > sample.count(",") else ","
        reader = csv.DictReader(fh, delimiter=delim)
        for idx, row in enumerate(reader, start=1):
            norm_row = {normalizar_texto(k): (v or "").strip() for k, v in row.items() if k}

            estado = normalizar_texto(norm_row.get("estadofuncionamiento") or norm_row.get("estado funcionamiento") or "")
            if estado and "cerrado" in estado:
                continue

            sistema = normalizar_texto(norm_row.get("tiposistemasaludglosa") or "")
            if sistema and "privado" in sistema and tipo_fijo is None:
                continue

            nombre = (
                norm_row.get("establecimientoglosa")
                or norm_row.get("nombre oficial")
                or norm_row.get("nombre")
                or norm_row.get("establecimiento")
                or ""
            )
            if not nombre:
                continue
            lat_raw = norm_row.get("latitud") or norm_row.get("lat") or norm_row.get("y")
            lon_raw = norm_row.get("longitud") or norm_row.get("lon") or norm_row.get("lng") or norm_row.get("x")
            coords = validar_coordenadas_chile(lat_raw, lon_raw)
            if not coords:
                continue
            lat, lon = coords

            tipo = tipo_fijo or clasificar_tipo_minsal(
                norm_row.get("tipoestablecimientoglosa")
                or norm_row.get("tipo establecimiento")
                or norm_row.get("tipo")
                or "",
                nombre,
                norm_row.get("certificacion") or "",
            )
            if not tipo or tipo not in TIPOS_VALIDOS:
                continue

            region_raw = norm_row.get("regionglosa") or norm_row.get("region") or norm_row.get("nombre region") or ""
            slug_region = resolver_slug_region(region_raw, lat, lon)
            if not slug_region:
                continue
            region_oficial = next(r["nombre"] for r in REGIONES_CHILE if r["slug"] == slug_region)
            comuna = norm_row.get("comunaglosa") or norm_row.get("comuna") or norm_row.get("nombre comuna") or "Sin comuna informada"
            direccion = construir_direccion(norm_row)
            atiende_urgencia = tipo in {"hospital", "sapu", "sar", "sur"} or "si" in normalizar_texto(
                norm_row.get("tieneserviciourgencia") or norm_row.get("tiene servicio de urgencia") or norm_row.get("urgencia") or ""
            )
            horario = norm_row.get("horario") or (
                "24 horas"
                if tipo in {"hospital", "sar", "comisaria", "pdi"}
                else ("Urgencia APS (verificar horario)" if tipo in {"sapu", "sur"} else "Lunes a viernes (confirmar horario local)")
            )
            codigo_id = (
                norm_row.get("establecimientocodigo")
                or norm_row.get("codigo")
                or norm_row.get("id")
                or f"{tipo}-{slug_region}-{idx}"
            )
            tel_raw = norm_row.get("telefonomovil_telefonofijo") or norm_row.get("telefono") or ""
            tel_clean = "" if normalizar_texto(tel_raw) in {"pendiente", "sin informacion", "no aplica", "0"} else tel_raw

            registros.append(
                {
                    "id": re.sub(r"[^a-zA-Z0-9_-]", "-", str(codigo_id))[:80],
                    "tipo": tipo,
                    "nombre": nombre,
                    "direccion": direccion,
                    "comuna": comuna,
                    "region": region_oficial,
                    "region_slug": slug_region,
                    "latitud": lat,
                    "longitud": lon,
                    "telefono": tel_clean,
                    "horario": horario,
                    "atiende_urgencia": bool(atiende_urgencia),
                    "fuente": fuente_url,
                    "fecha_actualizacion": fecha_hoy,
                    "verificado_por": verificado_por,
                }
            )
    return registros


def leer_carabineros_geojson(
    geojson_path: Path,
    fuente_url: str,
    fecha_hoy: str,
    verificado_por: str,
) -> list[dict[str, Any]]:
    registros: list[dict[str, Any]] = []
    if not geojson_path.exists():
        return registros
    gj = json.loads(geojson_path.read_text(encoding="utf-8", errors="replace"))
    for idx, feat in enumerate(gj.get("features") or [], start=1):
        props = feat.get("properties") or {}
        geom = feat.get("geometry") or {}
        coords_raw = geom.get("coordinates") or []
        lon_raw = coords_raw[0] if len(coords_raw) >= 2 else props.get("point_x")
        lat_raw = coords_raw[1] if len(coords_raw) >= 2 else props.get("point_y")
        coords = validar_coordenadas_chile(lat_raw, lon_raw)
        if not coords:
            continue
        lat, lon = coords

        raw_uni = str(props.get("nombre_uni") or "").strip()
        if not raw_uni:
            continue
        # Formatear nombre legible (evitando TODO MAYÚSCULAS)
        nombre = raw_uni.title()
        nombre = re.sub(r"\bScom\.?(?=\s|$)", "Subcomisaría", nombre)
        nombre = re.sub(r"\bSubcom\.?(?=\s|$)", "Subcomisaría", nombre)
        nombre = re.sub(r"\bCom\.?(?=\s|$)", "Comisaría", nombre)
        nombre = re.sub(r"\bTcia\.?(?=\s|$)", "Tenencia", nombre)
        nombre = re.sub(r"\bRet\.?(?=\s|$)", "Retén", nombre)
        nombre = re.sub(r"\bReten(?=\s|$)", "Retén", nombre)
        nombre = re.sub(r"(?<=.)\bDe\b", "de", nombre)
        nombre = re.sub(r"(?<=.)\bDel\b", "del", nombre)
        nombre = re.sub(r"(?<=.)\bY\b", "y", nombre)
        nombre = re.sub(r"\s+", " ", nombre).strip()
        if not nombre.lower().startswith("carabineros"):
            nombre = f"Carabineros — {nombre}"

        region_raw = str(props.get("nombre_reg") or props.get("zona") or "").strip()
        slug_region = resolver_slug_region(region_raw, lat, lon)
        if not slug_region:
            continue
        region_oficial = next(r["nombre"] for r in REGIONES_CHILE if r["slug"] == slug_region)
        comuna = str(props.get("nombre_com") or "Sin comuna informada").strip().title()
        comuna = re.sub(r"(?<=.)\bDe\b", "de", comuna)
        comuna = re.sub(r"(?<=.)\bDel\b", "del", comuna)
        comuna = re.sub(r"(?<=.)\bY\b", "y", comuna)

        tipo_via = str(props.get("tipo_de_vi") or "").strip().title()
        nom_via = str(props.get("nombre_de") or "").strip().title()
        num = str(props.get("numero") or "").strip()
        if normalizar_texto(tipo_via) in {"sin informacion", "s/i", "no aplica", "otro"}:
            tipo_via = ""
        if normalizar_texto(nom_via) in {"sin informacion", "s/i", "no aplica"}:
            nom_via = ""
        if normalizar_texto(num) in {"sin informacion", "s/i", "s/n", "0"}:
            num = ""
        if tipo_via and nom_via and normalizar_texto(nom_via).startswith(normalizar_texto(tipo_via)):
            tipo_via = ""
        partes_dir = [p for p in (tipo_via, nom_via, num) if p]
        direccion = " ".join(partes_dir) if partes_dir else f"{comuna} (ver punto en Google Maps)"

        cod = props.get("uni_cod") or feat.get("id") or f"carab-{slug_region}-{idx}"
        registros.append(
            {
                "id": re.sub(r"[^a-zA-Z0-9_-]", "-", f"carab-{cod}")[:80],
                "tipo": "comisaria",
                "nombre": nombre,
                "direccion": direccion,
                "comuna": comuna,
                "region": region_oficial,
                "region_slug": slug_region,
                "latitud": lat,
                "longitud": lon,
                "telefono": "133",
                "horario": "24 horas",
                "atiende_urgencia": True,
                "fuente": fuente_url,
                "fecha_actualizacion": fecha_hoy,
                "verificado_por": verificado_por,
            }
        )
    return registros


def intentar_descargar_minsal(destino: Path) -> bool:
    for url in MINSAL_DEIS_CSV_URLS:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "AsistenteFAE-USS/1.0"})
            with urllib.request.urlopen(req, timeout=12) as resp:
                if resp.status == 200:
                    destino.parent.mkdir(parents=True, exist_ok=True)
                    destino.write_bytes(resp.read())
                    return True
        except Exception:
            continue
    return False


def main() -> None:
    parser = argparse.ArgumentParser(description="Genera archivos JSON particionados por región para HU-55 (sin datos inventados).")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--minsal-csv", type=Path, default=None)
    parser.add_argument("--carabineros-csv", type=Path, default=None)
    parser.add_argument("--carabineros-geojson", type=Path, default=None)
    parser.add_argument("--pdi-csv", type=Path, default=None)
    parser.add_argument("--opd-csv", type=Path, default=None)
    parser.add_argument("--mejor-ninez-csv", type=Path, default=None)
    parser.add_argument("--download-minsal", action="store_true", help="Intentar descarga directa desde DEIS MINSAL")
    parser.add_argument("--verificado-por", default="pendiente_curador")
    args = parser.parse_args()

    fecha_hoy = dt.date.today().isoformat()
    registros_totales: list[dict[str, Any]] = []

    minsal_path = args.minsal_csv
    if args.download_minsal and not minsal_path:
        tmp_csv = ROOT_DIR / "data" / "fuentes_geo" / "establecimientos_minsal.csv"
        if intentar_descargar_minsal(tmp_csv):
            minsal_path = tmp_csv
            print(f"[build_establecimientos] Descarga oficial MINSAL completada en {tmp_csv}")
        else:
            print("[build_establecimientos] Aviso: fuente MINSAL no accesible en este entorno; no se inventarán registros.")

    if minsal_path:
        registros_totales.extend(
            leer_csv_estandar(
                minsal_path,
                tipo_fijo=None,
                fuente_url="https://repositoriodeis.minsal.cl/DatosAbiertos/Establecimientos_de_Salud/",
                fecha_hoy=fecha_hoy,
                verificado_por=args.verificado_por,
            )
        )
    if args.carabineros_csv:
        registros_totales.extend(
            leer_csv_estandar(
                args.carabineros_csv,
                tipo_fijo="comisaria",
                fuente_url="https://www.carabineros.cl/",
                fecha_hoy=fecha_hoy,
                verificado_por=args.verificado_por,
            )
        )
    if args.carabineros_geojson:
        registros_totales.extend(
            leer_carabineros_geojson(
                args.carabineros_geojson,
                fuente_url="https://geoportal.cl/geoserver/Cuarteles_Carabineros/wfs",
                fecha_hoy=fecha_hoy,
                verificado_por="Geoportal IDE Chile (Cuarteles de Carabineros)",
            )
        )
    if args.mejor_ninez_csv:
        registros_totales.extend(
            leer_csv_estandar(
                args.mejor_ninez_csv,
                tipo_fijo="servicio_proteccion",
                fuente_url="https://www.servicioproteccion.gob.cl/portal/Atencion-ciudadana/Atencion-en-regiones/",
                fecha_hoy=fecha_hoy,
                verificado_por="Servicio Nacional de Protección Especializada a la Niñez (Mejor Niñez)",
            )
        )
    if args.pdi_csv:
        registros_totales.extend(
            leer_csv_estandar(
                args.pdi_csv,
                tipo_fijo="pdi",
                fuente_url="https://www.pdichile.cl/",
                fecha_hoy=fecha_hoy,
                verificado_por=args.verificado_por,
            )
        )
    if args.opd_csv:
        registros_totales.extend(
            leer_csv_estandar(
                args.opd_csv,
                tipo_fijo="opd",
                fuente_url="https://www.servicioproteccion.gob.cl/",
                fecha_hoy=fecha_hoy,
                verificado_por=args.verificado_por,
            )
        )

    por_region: dict[str, list[dict[str, Any]]] = {r["slug"]: [] for r in REGIONES_CHILE}
    for reg in registros_totales:
        slug = reg.pop("region_slug")
        por_region[slug].append(reg)

    args.out_dir.mkdir(parents=True, exist_ok=True)
    indice_regiones = []

    for r in REGIONES_CHILE:
        slug = r["slug"]
        items = por_region[slug]
        comunas = sorted({it["comuna"] for it in items if it.get("comuna")})
        payload_region = {
            "region_slug": slug,
            "region": r["nombre"],
            "fecha_actualizacion": fecha_hoy,
            "total": len(items),
            "comunas": comunas,
            "registros": items,
        }
        out_file = args.out_dir / f"{slug}.json"
        out_file.write_text(json.dumps(payload_region, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

        indice_regiones.append(
            {
                "slug": slug,
                "nombre": r["nombre"],
                "bbox": [r["lat_min"], r["lat_max"], r["lon_min"], r["lon_max"]],
                "total": len(items),
                "comunas": comunas,
                "archivo": f"/data/establecimientos/{slug}.json",
            }
        )

    index_payload = {
        "version": "1.0.0",
        "fecha_compilacion": fecha_hoy,
        "nota": "Archivos particionados por región (ADR-09, PRI-13). Nunca contiene datos inventados.",
        "total_establecimientos": len(registros_totales),
        "regiones": indice_regiones,
    }
    (args.out_dir / "regiones_index.json").write_text(
        json.dumps(index_payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(
        f"[build_establecimientos] Generados {len(REGIONES_CHILE)} archivos regionales en {args.out_dir} "
        f"({len(registros_totales)} registros reales validados)."
    )


if __name__ == "__main__":
    main()
