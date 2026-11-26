"""
=================================================================================
Fase 1: Inventario, Verificación y Deduplicación de Fuentes (RAG FAE)
Reconstrucción del Corpus y Auditoría contra Matrices Originales
=================================================================================
"""

import os
import re
import hashlib
import unicodedata
from urllib.parse import urlparse
import pandas as pd
from docx import Document

BASE_DIR = r"Documentos\Documentos"

def limpiar_str(val):
    if val is None or pd.isna(val):
        return ""
    s = str(val)
    s = re.sub(r'[\r\n\t]+', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()

def normalizar_doi(doi_str, url_str=""):
    for candidate in [limpiar_str(doi_str).lower(), limpiar_str(url_str).lower()]:
        m = re.search(r'(10\.\d{4,9}/[-._;()/:a-z0-9]+)', candidate)
        if m:
            return m.group(1).rstrip('.,;)')
    return ""

def normalizar_titulo(t):
    s = limpiar_str(t).lower()
    s = ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')
    s = re.sub(r'[^a-z0-9]+', ' ', s).strip()
    return s

def clasificar_categoria_sugerida(it):
    sec = it["seccion"].lower()
    tit = it["titulo"].lower()
    aut = it["autor"].lower()
    if it["list_source"] == "USS_preparacion_previa":
        return "CAT-04"
    if "normativo" in sec:
        return "CAT-01"
    if "experiencia de nna" in sec:
        return "CAT-05"
    if "compromiso, duelo" in sec or it["list_source"] == "Autocuidado_Matriz_Completa":
        if ("orientaciones técnicas" in tit or "programa de familias de acogida" in tit) and ("sename" in aut or "servicio nacional" in aut):
            return "CAT-01"
        return "CAT-02"
    if any(k in sec for k in ["planificación de la permanencia", "modelos y guías de práctica", "investigación nacional", "literatura iberoamericana"]):
        return "CAT-03"
    return "CAT-03"

def clasificar_acceso_y_estrategia(it):
    u = it["url_original"].strip()
    dom = urlparse(u).netloc.lower().replace("www.", "") if u else ""
    doi = it["doi"]
    
    if doi:
        return dom, "DOI", "Cascada DOI: Crossref -> Unpaywall -> OpenAlex -> Semantic Scholar"
    if "pubmed.ncbi.nlm.nih.gov" in dom:
        return dom, "PUBMED", "Europe PMC / PubMed Central OA API (o abstract NCBI)"
    if "scholar.google.com" in dom:
        return dom, "GOOGLE_SCHOLAR", "Resolver título en OpenAlex/Crossref/Semantic Scholar -> obtener DOI -> cascada OA"
    if "bcn.cl" in dom:
        return dom, "NORMA_CHILE", "BCN LeyChile XML/HTML estructurado -> segmentar por artículo"
    if any(d in dom for d in ["sename.cl", "servicioproteccion.gob.cl", "unicef.org", "gov.uk", "digitallibrary.un.org"]):
        return dom, "PDF_OFICIAL", "Descarga directa PDF/HTML institucional -> PyMuPDF/trafilatura por página"
    if any(d in dom for d in ["ueaeprints.uea.ac.uk", "research-portal.uea.ac.uk", "diposit.ub.edu", "idus.us.es", "researchers.uss.cl", "scielo.isciii.es"]):
        return dom, "REPOSITORIO", "Ficha de repositorio (meta citation_pdf_url / enlace bitstream) -> descarga PDF/HTML"
    if any(d in dom for d in ["alianzaeditorial.es", "global.oup.com", "corambaaf.org.uk", "ediciones.uahurtado.cl", "jstor.org"]):
        return dom, "EDITORIAL", "Verificar OA (ej. JSTOR); si es comercial conservar ficha pública y metadatos"
    return dom, "OTRO", "Revisión caso a caso (PMC OA, revistas.um.es OJS, observatoriodelainfancia, alternativa abierta a ResearchGate)"

def ejecutar_fase1():
    f_auto = os.path.join(BASE_DIR, "Matriz_bibliografica_autocuidado_familias_acogida_2026.xlsx")
    f_uss = os.path.join(BASE_DIR, "Matriz_bibliografica_FAE_autocuidado_transiciones_USS_2026 (1).xlsx")
    f_virt1 = os.path.join(BASE_DIR, "Matriz_referencias_virtuales_FAE_transiciones_adopcion (1).xlsx")
    f_virt0 = os.path.join(BASE_DIR, "Matriz_referencias_virtuales_FAE_transiciones_adopcion.xlsx")
    f_docx = os.path.join(BASE_DIR, "Referencias_virtuales_FAE_transiciones_adopcion (1).docx")

    # 1. Verificación byte a byte de las matrices de referencias virtuales
    with open(f_virt1, "rb") as fp1, open(f_virt0, "rb") as fp0:
        b1, b0 = fp1.read(), fp0.read()
        sha_v1 = hashlib.sha256(b1).hexdigest()
        sha_v0 = hashlib.sha256(b0).hexdigest()
        son_identicos = (b1 == b0)

    print(f"[VERIFICACIÓN] Matriz_referencias_virtuales (.xlsx vs (1).xlsx):")
    print(f"  - SHA-256 original: {sha_v0}")
    print(f"  - SHA-256 copia(1): {sha_v1}")
    print(f"  - Idénticos byte a byte: {son_identicos} ({len(b0)} bytes)")

    # 2. Carga de hojas de los Excel y tabla del Word
    xls_uss = pd.ExcelFile(f_uss)
    df_trans = pd.read_excel(xls_uss, sheet_name='Transiciones y adopción')
    df_auto_uss = pd.read_excel(xls_uss, sheet_name='Matriz completa')
    df_prep_uss = pd.read_excel(xls_uss, sheet_name='USS preparación previa')
    df_orient_uss = pd.read_excel(xls_uss, sheet_name='Orientaciones preacogimiento')
    df_virt = pd.read_excel(f_virt0, sheet_name='Referencias')

    items = []
    # Lista A: Transiciones y adopción (47)
    for idx, row in df_trans.iterrows():
        v_row = df_virt.iloc[idx] if idx < len(df_virt) else {}
        url = limpiar_str(row.get('Enlace comprobado', ''))
        doi = normalizar_doi(row.get('DOI', ''), url)
        items.append({
            "list_source": "Transiciones_y_adopcion",
            "row_idx": idx + 1,
            "seccion": limpiar_str(row.get('Sección', '')),
            "autor": limpiar_str(row.get('Autor/Institución', '')),
            "anio": limpiar_str(row.get('Año', '')),
            "titulo": limpiar_str(row.get('Referencia/Título', '')),
            "pais": limpiar_str(row.get('País', '')),
            "objetivo": limpiar_str(row.get('Objetivo/Aporte', '')),
            "muestra": limpiar_str(row.get('Muestra', '')),
            "metodologia": limpiar_str(row.get('Metodología', '')),
            "hallazgos": limpiar_str(row.get('Hallazgos / aporte al bienestar', '')),
            "burnout": limpiar_str(row.get('Burnout / trauma secundario', '')),
            "recomendaciones": limpiar_str(row.get('Recomendaciones para FAE', '')),
            "doi": doi,
            "url_original": url,
            "estado": limpiar_str(row.get('Estado / relevancia', '')),
            "origen_matriz": "Matriz_FAE_transiciones_USS(Transiciones);Matriz_referencias_virtuales;Referencias_virtuales_DOCX"
        })

    # Lista B: Autocuidado Matriz Completa (44)
    for idx, row in df_auto_uss.iterrows():
        amb = limpiar_str(row.get('Ámbito', ''))
        url = limpiar_str(row.get('Enlace comprobado', ''))
        doi = normalizar_doi(row.get('DOI', ''), url)
        items.append({
            "list_source": "Autocuidado_Matriz_Completa",
            "row_idx": idx + 1,
            "seccion": f"Autocuidado y Bienestar ({amb})",
            "autor": limpiar_str(row.get('Autor', '')),
            "anio": limpiar_str(row.get('Año', '')),
            "titulo": limpiar_str(row.get('Título', '')),
            "pais": limpiar_str(row.get('País', '')),
            "objetivo": limpiar_str(row.get('Objetivo', '')),
            "muestra": limpiar_str(row.get('Muestra', '')),
            "metodologia": limpiar_str(row.get('Metodología', '')),
            "hallazgos": limpiar_str(row.get('Hallazgos sobre autocuidado/bienestar', '')),
            "burnout": limpiar_str(row.get('Burnout / trauma secundario', '')),
            "recomendaciones": limpiar_str(row.get('Recomendaciones para FAE', '')),
            "doi": doi,
            "url_original": url,
            "estado": limpiar_str(row.get('Nivel de relevancia', '')),
            "origen_matriz": "Matriz_autocuidado_2026;Matriz_FAE_transiciones_USS(Matriz_completa)"
        })

    # Lista C: USS preparación previa (4)
    for idx, row in df_prep_uss.iterrows():
        url = limpiar_str(row.get('Enlace comprobado', ''))
        doi = normalizar_doi(row.get('DOI', ''), url)
        items.append({
            "list_source": "USS_preparacion_previa",
            "row_idx": idx + 1,
            "seccion": limpiar_str(row.get('Sección', '')),
            "autor": limpiar_str(row.get('Autor/Institución', '')),
            "anio": limpiar_str(row.get('Año', '')),
            "titulo": limpiar_str(row.get('Referencia/Título', '')),
            "pais": limpiar_str(row.get('País', '')),
            "objetivo": limpiar_str(row.get('Objetivo/Aporte', '')),
            "muestra": limpiar_str(row.get('Muestra', '')),
            "metodologia": limpiar_str(row.get('Metodología', '')),
            "hallazgos": limpiar_str(row.get('Hallazgos / aporte al bienestar', '')),
            "burnout": limpiar_str(row.get('Burnout / trauma secundario', '')),
            "recomendaciones": limpiar_str(row.get('Recomendaciones para FAE', '')),
            "doi": doi,
            "url_original": url,
            "estado": limpiar_str(row.get('Estado / relevancia', '')),
            "origen_matriz": "Matriz_FAE_transiciones_USS(USS_preparacion_previa)"
        })

    # 3. Deduplicación primaria por DOI normalizado o título normalizado -> 94 fuentes
    manifest_94 = []
    seen_dois = {}
    seen_titles = {}
    for it in items:
        d = it["doi"]
        nt = normalizar_titulo(it["titulo"])
        if d and d in seen_dois:
            manifest_94[seen_dois[d]]["origen_matriz"] += ";" + it["origen_matriz"]
            continue
        if nt and nt in seen_titles:
            manifest_94[seen_titles[nt]]["origen_matriz"] += ";" + it["origen_matriz"]
            continue
        pos = len(manifest_94)
        if d:
            seen_dois[d] = pos
        if nt:
            seen_titles[nt] = pos
        manifest_94.append(it)

    rows_csv = []
    for idx, it in enumerate(manifest_94, 1):
        fid = f"F{idx:03d}"
        dom, tipo_acc, estrat = clasificar_acceso_y_estrategia(it)
        cat = clasificar_categoria_sugerida(it)
        rows_csv.append({
            "id_fuente": fid,
            "categoria_sugerida": cat,
            "seccion": it["seccion"],
            "autor": it["autor"],
            "anio": it["anio"],
            "titulo": it["titulo"],
            "doi": it["doi"],
            "url_original": it["url_original"],
            "dominio": dom,
            "tipo_acceso": tipo_acc,
            "estrategia_sugerida": estrat,
            "origen_matriz": it["origen_matriz"]
        })

    df_man = pd.DataFrame(rows_csv)
    df_man.to_csv("manifiesto_fuentes_FAE.csv", index=False, encoding="utf-8")
    print(f"[OK] manifiesto_fuentes_FAE.csv generado con {len(df_man)} fuentes.")
    return df_man, len(df_orient_uss)

if __name__ == "__main__":
    ejecutar_fase1()

