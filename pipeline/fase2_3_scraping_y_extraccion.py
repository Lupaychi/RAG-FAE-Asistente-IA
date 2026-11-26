"""
=================================================================================
Fases 2 y 3: Adquisición Web Responsable (Scraping + APIs OA) y Extracción Limpia
Proyecto: Reconstrucción del Corpus RAG FAE Chile (SPE / USS)
Contacto API / User-Agent: chris.viva123@gmail.com
=================================================================================
"""

import os
import re
import time
import json
import hashlib
import urllib.parse
from urllib.parse import urlparse, urljoin
import xml.etree.ElementTree as ET

import requests
import pandas as pd
import fitz  # PyMuPDF
import trafilatura
from bs4 import BeautifulSoup
from langdetect import detect, LangDetectException

EMAIL = "chris.viva123@gmail.com"
USER_AGENT = f"ProyectoRAG-FAE-USS/1.0 (Academic Research; mailto:{EMAIL})"
HEADERS = {
    "User-Agent": USER_AGENT,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,application/pdf,*/*;q=0.8",
    "Accept-Language": "es-CL,es;q=0.9,en;q=0.8"
}

CACHE_DIR = "cache_scraping"
TEXTOS_DIR = "textos_extraidos"
os.makedirs(CACHE_DIR, exist_ok=True)
os.makedirs(TEXTOS_DIR, exist_ok=True)

# Control de retardo por dominio (1.0s mínimo entre solicitudes al mismo host)
LAST_DOMAIN_CALL = {}

def esperar_dominio(url, min_delay=1.0):
    dom = urlparse(url).netloc.lower()
    if not dom:
        return
    now = time.time()
    elapsed = now - LAST_DOMAIN_CALL.get(dom, 0)
    if elapsed < min_delay:
        time.sleep(min_delay - elapsed)
    LAST_DOMAIN_CALL[dom] = time.time()

def http_get_cached(url, is_binary=False, timeout=20, max_retries=2):
    """
    Realiza GET con caché en disco, respeto de rate-limit por dominio y reintentos.
    No intenta evadir bloqueos 403/401 ni captchas.
    """
    url_hash = hashlib.sha256(url.encode("utf-8")).hexdigest()[:24]
    meta_path = os.path.join(CACHE_DIR, f"{url_hash}.meta.json")
    body_path = os.path.join(CACHE_DIR, f"{url_hash}.body")

    if os.path.exists(meta_path) and os.path.exists(body_path):
        try:
            with open(meta_path, "r", encoding="utf-8") as fm:
                meta = json.load(fm)
            mode = "rb" if is_binary else "r"
            kw = {} if is_binary else {"encoding": "utf-8", "errors": "replace"}
            with open(body_path, mode, **kw) as fb:
                content = fb.read()
            return meta.get("status", 200), meta.get("final_url", url), meta.get("content_type", ""), content
        except Exception:
            pass

    for attempt in range(max_retries + 1):
        try:
            esperar_dominio(url, min_delay=1.0)
            resp = requests.get(url, headers=HEADERS, timeout=timeout, allow_redirects=True)
            ctype = resp.headers.get("Content-Type", "").lower()
            status = resp.status_code
            final_url = resp.url

            if status in (429, 502, 503, 504) and attempt < max_retries:
                time.sleep(2.0 * (attempt + 1))
                continue

            if status == 200:
                with open(meta_path, "w", encoding="utf-8") as fm:
                    json.dump({"status": status, "final_url": final_url, "content_type": ctype, "url": url}, fm)
                if is_binary or "application/pdf" in ctype:
                    with open(body_path, "wb") as fb:
                        fb.write(resp.content)
                    return status, final_url, ctype, resp.content
                else:
                    text = resp.text
                    with open(body_path, "w", encoding="utf-8", errors="replace") as fb:
                        fb.write(text)
                    return status, final_url, ctype, text
            else:
                return status, final_url, ctype, b"" if is_binary else ""
        except Exception as e:
            if attempt == max_retries:
                return 0, url, str(e), b"" if is_binary else ""
            time.sleep(1.5)
    return 0, url, "timeout", b"" if is_binary else ""

# ==============================================================================
# LIMPIEZA NLP Y EXTRACCIÓN DE PDF / HTML / XML
# ==============================================================================

def limpiar_texto_estructurado(texto):
    if not texto:
        return ""
    # Corregir corte de palabras con guion al final de línea
    texto = re.sub(r'(\w)-\s*\n\s*(\w)', r'\1\2', texto)
    # Eliminar caracteres de control excepto saltos de línea
    texto = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', '', texto)
    # Normalizar espacios dentro de cada línea
    lineas = []
    for line in texto.splitlines():
        line_clean = re.sub(r'[ \t]+', ' ', line).strip()
        # Omitir números de página sueltos
        if re.fullmatch(r'[-–—]?\s*\d{1,4}\s*[-–—]?', line_clean):
            continue
        if re.fullmatch(r'(página|page|pág\.?)\s*\d+(\s*(de|of)\s*\d+)?', line_clean.lower()):
            continue
        lineas.append(line_clean)
    texto_unido = "\n".join(lineas)
    # Reducir más de 2 saltos de línea seguidos
    texto_unido = re.sub(r'\n{3,}', '\n\n', texto_unido).strip()
    return texto_unido

def separar_bibliografia_final(texto):
    """
    Separa la sección de Referencias / Bibliografía extensa al final del documento
    para conservarla en metadatos y no contaminar los vectores semánticos.
    """
    patrones = [
        r'\n(?:REFERENCIAS BIBLIOGRÁFICAS|REFERENCIAS|BIBLIOGRAFÍA|REFERENCES|LITERATURE CITED)\s*\n',
    ]
    for pat in patrones:
        matches = list(re.finditer(pat, texto, flags=re.IGNORECASE))
        if matches:
            last_m = matches[-1]
            # Solo cortar si está en el último 35% del documento
            if last_m.start() > len(texto) * 0.60:
                cuerpo = texto[:last_m.start()].strip()
                bib = texto[last_m.end():].strip()
                return cuerpo, bib[:10000]
    return texto, ""

def extraer_pdf_bytes(pdf_bytes):
    """
    Extrae texto página por página con PyMuPDF conservando marcador [Página N].
    """
    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        paginas_txt = []
        num_pages = len(doc)
        for i, page in enumerate(doc, start=1):
            t = page.get_text("text")
            t_clean = limpiar_texto_estructurado(t)
            if len(t_clean) > 30:
                paginas_txt.append(f"[Página {i}]\n{t_clean}")
        doc.close()
        full_text = "\n\n".join(paginas_txt)
        cuerpo, bib = separar_bibliografia_final(full_text)
        return cuerpo, num_pages, bib
    except Exception as e:
        return "", 0, ""

def extraer_html_texto(html_str, url=""):
    if not html_str:
        return ""
    try:
        extracted = trafilatura.extract(html_str, include_comments=False, include_tables=True, url=url)
        if extracted and len(extracted.split()) >= 80:
            return limpiar_texto_estructurado(extracted)
    except Exception:
        pass
    try:
        soup = BeautifulSoup(html_str, "html.parser")
        for tag in soup(["script", "style", "nav", "footer", "header", "noscript", "aside"]):
            tag.decompose()
        txt = soup.get_text(separator="\n")
        return limpiar_texto_estructurado(txt)
    except Exception:
        return ""

def buscar_pdf_en_html(html_str, base_url):
    """
    Busca metaetiquetas citation_pdf_url o enlaces directos a PDF en repositorios.
    """
    if not html_str:
        return None
    try:
        soup = BeautifulSoup(html_str, "html.parser")
        # 1. Meta citation_pdf_url / eprints.document_url
        for meta_name in ["citation_pdf_url", "eprints.document_url", "bepress_citation_pdf_url"]:
            m = soup.find("meta", attrs={"name": re.compile(f"^{meta_name}$", re.I)})
            if m and m.get("content"):
                return urljoin(base_url, m["content"].strip())
        # 2. Enlaces a bitstream o .pdf
        for a in soup.find_all("a", href=True):
            href = a["href"].strip()
            low = href.lower()
            if (low.endswith(".pdf") or "/bitstream/" in low or "/article/download/" in low or " opt=7" in low) and not "robots" in low:
                return urljoin(base_url, href)
    except Exception:
        pass
    return None

def reconstruir_abstract_openalex(inv_idx):
    if not inv_idx or not isinstance(inv_idx, dict):
        return ""
    pos_word = {}
    for word, positions in inv_idx.items():
        for p in positions:
            pos_word[p] = word
    if not pos_word:
        return ""
    max_pos = max(pos_word.keys())
    words = [pos_word.get(i, "") for i in range(max_pos + 1)]
    return " ".join(w for w in words if w).strip()

def detectar_idioma_seguro(texto):
    if not texto or len(texto.strip()) < 20:
        return "es"
    try:
        lang = detect(texto[:4000])
        if lang in ("es", "en", "pt", "fr"):
            return lang
        return "es"
    except LangDetectException:
        return "es"

# ==============================================================================
# ESTRATEGIAS ESPECÍFICAS DE ADQUISICIÓN (FASE 2)
# ==============================================================================

def extraer_ley_bcn(id_norma, url_original):
    """
    Descarga el XML oficial de BCN LeyChile y segmenta por artículo.
    """
    xml_url = f"https://www.leychile.cl/Consulta/obtxml?opt=7&idNorma={id_norma}"
    status, final_url, ctype, raw_bytes = http_get_cached(xml_url, is_binary=True)
    if status != 200 or not raw_bytes:
        return None, status, xml_url, "Fallo descarga XML BCN"

    try:
        xml_text = raw_bytes.decode("utf-8", errors="replace")
        root = ET.fromstring(xml_text)
        ns = {"lc": "http://www.leychile.cl/esquemas"}
        fecha_ver = root.attrib.get("fechaVersion", "2026")

        partes = []
        # Extraer Encabezado
        for enc in root.findall(".//{*}Encabezado/{*}Texto"):
            if enc.text:
                partes.append(f"[Encabezado de la Norma | Fecha versión: {fecha_ver}]\n{limpiar_texto_estructurado(enc.text)}")

        # Extraer cada EstructuraFuncional (Artículos / Títulos / Disposiciones)
        art_count = 0
        for ef in root.findall(".//{*}EstructuraFuncional"):
            tipo_parte = ef.attrib.get("tipoParte", "Artículo")
            id_parte = ef.attrib.get("idParte", "")
            txts = [t.text for t in ef.findall("./{*}Texto") if t.text]
            if not txts:
                continue
            bloque = limpiar_texto_estructurado("\n".join(txts))
            if len(bloque) > 20:
                art_count += 1
                partes.append(f"[{tipo_parte} #{art_count} | Vigencia: {fecha_ver}]\n{bloque}")

        full_norma = "\n\n".join(partes)
        return {
            "texto": full_norma,
            "nivel_contenido": "texto_completo",
            "metodo": f"BCN_XML_Estructurado ({art_count} bloques/artículos)",
            "paginas": art_count,
            "url_final": xml_url,
            "fecha_version": fecha_ver
        }, 200, xml_url, "OK"
    except Exception as e:
        return None, status, xml_url, f"Error parseando XML BCN: {e}"

def consultar_cascada_doi(doi, logs, id_fuente):
    """
    Ejecuta cascada para un DOI:
      1. Crossref (metadatos + abstract JATS + links)
      2. Unpaywall (con email=chris.viva123@gmail.com)
      3. OpenAlex (oa_url + abstract_inverted_index)
      4. Europe PMC (fullTextXML si está en PMC + abstractText)
      5. Semantic Scholar (openAccessPdf + abstract)
    """
    abstract_collected = ""
    oa_candidates = []
    licencia = ""

    # 1. Crossref
    cr_url = f"https://api.crossref.org/works/{urllib.parse.quote(doi)}?mailto={EMAIL}"
    st_cr, _, _, body_cr = http_get_cached(cr_url)
    if st_cr == 200 and body_cr:
        try:
            msg = json.loads(body_cr).get("message", {})
            abs_jats = msg.get("abstract", "")
            if abs_jats:
                abstract_collected = re.sub(r'<[^>]+>', ' ', abs_jats).strip()
            for lic in msg.get("license", []):
                if lic.get("URL"):
                    licencia = lic["URL"]
                    break
            for lnk in msg.get("link", []):
                if lnk.get("content-type") == "application/pdf" and lnk.get("URL"):
                    oa_candidates.append(("Crossref_Link_PDF", lnk["URL"]))
        except Exception:
            pass
    logs.append({
        "id_fuente": id_fuente, "estrategia": "Crossref_API", "url_intentada": cr_url,
        "url_final": cr_url, "http_status": st_cr, "metodo_extraccion": "JSON_Metadata",
        "num_paginas": 0, "num_palabras": len(abstract_collected.split()), "motivo_fallo": "OK" if st_cr == 200 else "HTTP_Error"
    })

    # 2. Unpaywall
    upw_url = f"https://api.unpaywall.org/v2/{urllib.parse.quote(doi)}?email={EMAIL}"
    st_upw, _, _, body_upw = http_get_cached(upw_url)
    if st_upw == 200 and body_upw:
        try:
            upw = json.loads(body_upw)
            best_oa = upw.get("best_oa_location") or {}
            if best_oa.get("license"):
                licencia = best_oa.get("license")
            for loc in [best_oa] + (upw.get("oa_locations") or []):
                if not loc:
                    continue
                if loc.get("url_for_pdf"):
                    oa_candidates.append(("Unpaywall_PDF", loc["url_for_pdf"]))
                if loc.get("url"):
                    oa_candidates.append(("Unpaywall_Landing", loc["url"]))
        except Exception:
            pass
    logs.append({
        "id_fuente": id_fuente, "estrategia": "Unpaywall_API", "url_intentada": upw_url,
        "url_final": upw_url, "http_status": st_upw, "metodo_extraccion": "OA_Discovery",
        "num_paginas": 0, "num_palabras": 0, "motivo_fallo": f"Candidatos OA: {len(oa_candidates)}"
    })

    # 3. OpenAlex
    oa_api_url = f"https://api.openalex.org/works/https://doi.org/{urllib.parse.quote(doi)}?mailto={EMAIL}"
    st_oa, _, _, body_oa = http_get_cached(oa_api_url)
    if st_oa == 200 and body_oa:
        try:
            oa_data = json.loads(body_oa)
            if not abstract_collected and oa_data.get("abstract_inverted_index"):
                abstract_collected = reconstruir_abstract_openalex(oa_data["abstract_inverted_index"])
            oa_info = oa_data.get("open_access") or {}
            if oa_info.get("oa_url"):
                oa_candidates.append(("OpenAlex_OA", oa_info["oa_url"]))
            for loc in oa_data.get("locations") or []:
                if loc.get("pdf_url"):
                    oa_candidates.append(("OpenAlex_Loc_PDF", loc["pdf_url"]))
        except Exception:
            pass
    logs.append({
        "id_fuente": id_fuente, "estrategia": "OpenAlex_API", "url_intentada": oa_api_url,
        "url_final": oa_api_url, "http_status": st_oa, "metodo_extraccion": "OA_and_Abstract",
        "num_paginas": 0, "num_palabras": len(abstract_collected.split()), "motivo_fallo": "OK" if st_oa == 200 else "No_encontrado"
    })

    # 4. Europe PMC (check fullTextXML & abstract)
    epmc_url = f"https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=DOI:{urllib.parse.quote(doi)}&resultType=core&format=json"
    st_ep, _, _, body_ep = http_get_cached(epmc_url)
    if st_ep == 200 and body_ep:
        try:
            res_list = json.loads(body_ep).get("resultList", {}).get("result", [])
            if res_list:
                r0 = res_list[0]
                if not abstract_collected and r0.get("abstractText"):
                    abstract_collected = limpiar_texto_estructurado(r0["abstractText"])
                pmcid = r0.get("pmcid")
                if pmcid:
                    xml_pmc_url = f"https://www.ebi.ac.uk/europepmc/webservices/rest/{pmcid}/fullTextXML"
                    st_x, _, _, body_x = http_get_cached(xml_pmc_url)
                    if st_x == 200 and body_x and "<body" in body_x:
                        soup_x = BeautifulSoup(body_x, "xml")
                        txt_pmc = limpiar_texto_estructurado(soup_x.get_text(separator="\n"))
                        if len(txt_pmc.split()) > 300:
                            cuerpo, bib = separar_bibliografia_final(txt_pmc)
                            logs.append({
                                "id_fuente": id_fuente, "estrategia": "EuropePMC_FullTextXML", "url_intentada": xml_pmc_url,
                                "url_final": xml_pmc_url, "http_status": 200, "metodo_extraccion": "EuropePMC_XML",
                                "num_paginas": 1, "num_palabras": len(cuerpo.split()), "motivo_fallo": "OK_Texto_Completo"
                            })
                            return {
                                "texto": cuerpo,
                                "bibliografia_extraida": bib,
                                "nivel_contenido": "texto_completo",
                                "metodo": "EuropePMC_FullTextXML",
                                "paginas": 1,
                                "url_final": xml_pmc_url,
                                "licencia": licencia or "Open Access (PMC)"
                            }
        except Exception:
            pass

    # 5. Probar descarga de candidatos OA (PDF o HTML abierto como SciELO/MDPI/Revistas)
    seen_cand = set()
    for strat_name, cand_url in oa_candidates:
        if not cand_url or cand_url in seen_cand:
            continue
        seen_cand.add(cand_url)
        # Evitar dominios que bloquean scraping o muros de pago cerrados conocidos sin PDF directo
        dom_c = urlparse(cand_url).netloc.lower()
        if "researchgate.net" in dom_c or "academia.edu" in dom_c:
            continue

        is_pdf_guess = cand_url.lower().endswith(".pdf") or "pdf" in cand_url.lower()
        st_c, fin_u, ctype_c, content_c = http_get_cached(cand_url, is_binary=is_pdf_guess)
        if st_c == 200 and content_c:
            # Caso A: Es un PDF real
            if (isinstance(content_c, bytes) and content_c[:4] == b"%PDF") or "application/pdf" in ctype_c:
                if isinstance(content_c, str):
                    _, _, _, content_c = http_get_cached(cand_url, is_binary=True)
                if isinstance(content_c, bytes) and content_c[:4] == b"%PDF":
                    txt_pdf, n_pages, bib = extraer_pdf_bytes(content_c)
                    words = len(txt_pdf.split())
                    logs.append({
                        "id_fuente": id_fuente, "estrategia": strat_name, "url_intentada": cand_url,
                        "url_final": fin_u, "http_status": st_c, "metodo_extraccion": "PyMuPDF",
                        "num_paginas": n_pages, "num_palabras": words, "motivo_fallo": "OK_PDF" if words > 250 else "PDF_sin_texto_suficiente"
                    })
                    if words > 250:
                        return {
                            "texto": txt_pdf,
                            "bibliografia_extraida": bib,
                            "nivel_contenido": "texto_completo",
                            "metodo": f"{strat_name} (PyMuPDF)",
                            "paginas": n_pages,
                            "url_final": fin_u,
                            "licencia": licencia or "Open Access"
                        }
            # Caso B: Es una página HTML (ej. SciELO, MDPI, repositorio con enlace a PDF)
            elif isinstance(content_c, str) or isinstance(content_c, bytes):
                html_s = content_c.decode("utf-8", errors="replace") if isinstance(content_c, bytes) else content_c
                # Buscar si la landing page tiene citation_pdf_url
                sub_pdf = buscar_pdf_en_html(html_s, fin_u)
                if sub_pdf and sub_pdf not in seen_cand:
                    seen_cand.add(sub_pdf)
                    st_p, fin_p, _, bytes_p = http_get_cached(sub_pdf, is_binary=True)
                    if st_p == 200 and isinstance(bytes_p, bytes) and bytes_p[:4] == b"%PDF":
                        txt_pdf, n_pages, bib = extraer_pdf_bytes(bytes_p)
                        words = len(txt_pdf.split())
                        logs.append({
                            "id_fuente": id_fuente, "estrategia": f"{strat_name}->MetaPDF", "url_intentada": sub_pdf,
                            "url_final": fin_p, "http_status": st_p, "metodo_extraccion": "PyMuPDF",
                            "num_paginas": n_pages, "num_palabras": words, "motivo_fallo": "OK_PDF" if words > 250 else "PDF_corto"
                        })
                        if words > 250:
                            return {
                                "texto": txt_pdf,
                                "bibliografia_extraida": bib,
                                "nivel_contenido": "texto_completo",
                                "metodo": f"{strat_name}->MetaPDF (PyMuPDF)",
                                "paginas": n_pages,
                                "url_final": fin_p,
                                "licencia": licencia or "Open Access"
                            }
                # Si no hay PDF o falló, extraer artículo HTML si es extenso (ej. SciELO)
                txt_html = extraer_html_texto(html_s, url=fin_u)
                words_h = len(txt_html.split())
                logs.append({
                    "id_fuente": id_fuente, "estrategia": f"{strat_name}_HTML", "url_intentada": cand_url,
                    "url_final": fin_u, "http_status": st_c, "metodo_extraccion": "trafilatura",
                    "num_paginas": 1, "num_palabras": words_h, "motivo_fallo": "OK_HTML" if words_h > 400 else "Solo_Landing_o_Resumen"
                })
                if words_h > 450:
                    cuerpo, bib = separar_bibliografia_final(txt_html)
                    return {
                        "texto": cuerpo,
                        "bibliografia_extraida": bib,
                        "nivel_contenido": "texto_completo",
                        "metodo": f"{strat_name} (trafilatura HTML)",
                        "paginas": 1,
                        "url_final": fin_u,
                        "licencia": licencia or "Open Access"
                    }
        else:
            logs.append({
                "id_fuente": id_fuente, "estrategia": strat_name, "url_intentada": cand_url,
                "url_final": fin_u, "http_status": st_c, "metodo_extraccion": "Descarga",
                "num_paginas": 0, "num_palabras": 0, "motivo_fallo": f"HTTP_{st_c}"
            })

    # Si está tras muro de pago pero obtuvimos el abstract legítimo de Crossref/OpenAlex/EuropePMC
    if abstract_collected and len(abstract_collected.split()) >= 25:
        return {
            "texto": abstract_collected,
            "bibliografia_extraida": "",
            "nivel_contenido": "resumen_abstract",
            "metodo": "API_Official_Abstract (Crossref/OpenAlex/EuropePMC)",
            "paginas": 1,
            "url_final": f"https://doi.org/{doi}",
            "licencia": licencia or "Paywall (Solo Abstract Público)"
        }

    return None

# ==============================================================================
# RESOLUCIÓN DE GOOGLE SCHOLAR, PUBMED, REPOSITORIOS, PDF OFICIALES Y OTROS
# ==============================================================================

RESOLVED_GOOGLE_SCHOLAR = {
    "F010": {
        "doi": "",
        "url_definitiva": "https://researchers.uss.cl/es/publications/parentalidad-cuidados-y-bienestar-infantil-el-desaf%C3%ADo-de-la-inter/",
        "tipo_acceso_nuevo": "REPOSITORIO"
    },
    "F020": {
        "doi": "10.17561/rej.n19.a7",
        "url_definitiva": "https://revistaselectronicas.ujaen.es/index.php/rej/article/download/5146/4547",
        "tipo_acceso_nuevo": "DOI"
    },
    "F021": {
        "doi": "",
        "url_definitiva": "https://nreg.es/ojs/index.php/RDC/article/view/1106",
        "tipo_acceso_nuevo": "REPOSITORIO"
    },
    "F029": {
        "doi": "10.1177/0308575914522558",
        "url_definitiva": "https://doi.org/10.1177/0308575914522558",
        "tipo_acceso_nuevo": "DOI"
    },
    "F030": {
        "doi": "10.1080/0075417x.2017.1323946",
        "url_definitiva": "https://doi.org/10.1080/0075417x.2017.1323946",
        "tipo_acceso_nuevo": "DOI"
    },
    "F031": {
        "doi": "10.1016/j.childyouth.2018.12.002",
        "url_definitiva": "https://doi.org/10.1016/j.childyouth.2018.12.002",
        "tipo_acceso_nuevo": "DOI"
    },
    "F046": {
        "doi": "10.1080/10926755.2019.1579132",
        "url_definitiva": "https://doi.org/10.1080/10926755.2019.1579132",
        "tipo_acceso_nuevo": "DOI"
    }
}

def adquirir_pubmed(pmid, id_fuente, logs):
    epmc_url = f"https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:{pmid}&resultType=core&format=json"
    st, _, _, body = http_get_cached(epmc_url)
    if st == 200 and body:
        try:
            res_list = json.loads(body).get("resultList", {}).get("result", [])
            if res_list:
                r0 = res_list[0]
                doi = r0.get("doi", "")
                pmcid = r0.get("pmcid", "")
                abs_txt = limpiar_texto_estructurado(r0.get("abstractText", ""))
                logs.append({
                    "id_fuente": id_fuente, "estrategia": "EuropePMC_PMID", "url_intentada": epmc_url,
                    "url_final": epmc_url, "http_status": 200, "metodo_extraccion": "EuropePMC_JSON",
                    "num_paginas": 1, "num_palabras": len(abs_txt.split()),
                    "motivo_fallo": f"PMID={pmid} DOI={doi} PMCID={pmcid}"
                })
                if doi:
                    res_doi = consultar_cascada_doi(doi, logs, id_fuente)
                    if res_doi:
                        res_doi["doi_resuelto"] = doi
                        return res_doi
                if abs_txt:
                    return {
                        "texto": abs_txt,
                        "bibliografia_extraida": "",
                        "nivel_contenido": "resumen_abstract",
                        "metodo": "EuropePMC_PubMed_Abstract",
                        "paginas": 1,
                        "url_final": f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/",
                        "licencia": "PubMed Public Abstract",
                        "doi_resuelto": doi
                    }
        except Exception as e:
            logs.append({
                "id_fuente": id_fuente, "estrategia": "EuropePMC_PMID", "url_intentada": epmc_url,
                "url_final": epmc_url, "http_status": st, "metodo_extraccion": "Error",
                "num_paginas": 0, "num_palabras": 0, "motivo_fallo": str(e)
            })
    return None

def adquirir_web_o_pdf_directo(url, id_fuente, tipo_acceso, logs, titulo="", autor=""):
    """
    Descarga y extrae PDF directo, repositorio institucional, PMC o sitio web oficial.
    Respeta bloqueos de ResearchGate y muros editoriales.
    """
    dom = urlparse(url).netloc.lower()

    # Caso especial 1: PMC directo (ej. F066 PMC4788597)
    m_pmc = re.search(r'(PMC\d+)', url, re.I)
    if m_pmc:
        pmcid = m_pmc.group(1).upper()
        xml_pmc_url = f"https://www.ebi.ac.uk/europepmc/webservices/rest/{pmcid}/fullTextXML"
        st_x, _, _, body_x = http_get_cached(xml_pmc_url)
        if st_x == 200 and body_x and "<body" in body_x:
            soup_x = BeautifulSoup(body_x, "xml")
            txt_pmc = limpiar_texto_estructurado(soup_x.get_text(separator="\n"))
            cuerpo, bib = separar_bibliografia_final(txt_pmc)
            words = len(cuerpo.split())
            logs.append({
                "id_fuente": id_fuente, "estrategia": "EuropePMC_FullTextXML", "url_intentada": xml_pmc_url,
                "url_final": xml_pmc_url, "http_status": 200, "metodo_extraccion": "EuropePMC_XML",
                "num_paginas": 1, "num_palabras": words, "motivo_fallo": "OK_Texto_Completo"
            })
            if words > 250:
                return {
                    "texto": cuerpo,
                    "bibliografia_extraida": bib,
                    "nivel_contenido": "texto_completo",
                    "metodo": "EuropePMC_FullTextXML",
                    "paginas": 1,
                    "url_final": xml_pmc_url,
                    "licencia": "Open Access (PMC)"
                }

    # Caso especial 2: ResearchGate (no sortear protecciones, buscar en OpenAlex por título)
    if "researchgate.net" in dom:
        logs.append({
            "id_fuente": id_fuente, "estrategia": "Política_No_Scraping_ResearchGate", "url_intentada": url,
            "url_final": url, "http_status": 403, "metodo_extraccion": "Omitido_Por_Regla",
            "num_paginas": 0, "num_palabras": 0, "motivo_fallo": "ResearchGate bloquea acceso automatizado; buscando en OpenAlex"
        })
        q_oa = urllib.parse.quote(titulo[:120])
        oa_search = f"https://api.openalex.org/works?search={q_oa}&per-page=3&mailto={EMAIL}"
        st_oa, _, _, body_oa = http_get_cached(oa_search)
        if st_oa == 200 and body_oa:
            try:
                res = json.loads(body_oa).get("results", [])
                for r0 in res:
                    abs_inv = r0.get("abstract_inverted_index")
                    if abs_inv:
                        abs_txt = reconstruir_abstract_openalex(abs_inv)
                        if len(abs_txt.split()) > 30:
                            return {
                                "texto": abs_txt,
                                "bibliografia_extraida": "",
                                "nivel_contenido": "resumen_abstract",
                                "metodo": "OpenAlex_Alternative_Search",
                                "paginas": 1,
                                "url_final": url,
                                "licencia": "Resumen Académico Abierto"
                            }
            except Exception:
                pass
        return None

    # Descarga directa (PDF o HTML)
    is_pdf = url.lower().endswith(".pdf") or "/download/" in url.lower()
    st, fin_u, ctype, content = http_get_cached(url, is_binary=is_pdf)
    if st != 200 or not content:
        logs.append({
            "id_fuente": id_fuente, "estrategia": f"Direct_{tipo_acceso}", "url_intentada": url,
            "url_final": fin_u, "http_status": st, "metodo_extraccion": "HTTP_GET",
            "num_paginas": 0, "num_palabras": 0, "motivo_fallo": f"HTTP_{st}"
        })
        return None

    # Si es PDF binario
    if (isinstance(content, bytes) and content[:4] == b"%PDF") or "application/pdf" in ctype:
        if isinstance(content, str):
            _, _, _, content = http_get_cached(url, is_binary=True)
        if isinstance(content, bytes) and content[:4] == b"%PDF":
            txt_pdf, n_pages, bib = extraer_pdf_bytes(content)
            words = len(txt_pdf.split())
            logs.append({
                "id_fuente": id_fuente, "estrategia": f"Direct_PDF_{tipo_acceso}", "url_intentada": url,
                "url_final": fin_u, "http_status": 200, "metodo_extraccion": "PyMuPDF",
                "num_paginas": n_pages, "num_palabras": words, "motivo_fallo": "OK_PDF" if words > 150 else "PDF_corto"
            })
            if words > 150:
                return {
                    "texto": txt_pdf,
                    "bibliografia_extraida": bib,
                    "nivel_contenido": "texto_completo",
                    "metodo": "Descarga_Directa_PDF (PyMuPDF)",
                    "paginas": n_pages,
                    "url_final": fin_u,
                    "licencia": "Acceso Abierto / Institucional"
                }

    # Si es HTML (Repositorio, Editorial, Portal oficial)
    html_s = content.decode("utf-8", errors="replace") if isinstance(content, bytes) else content

    # 1. En repositorios o portales oficiales, buscar enlace a PDF depositado
    if tipo_acceso in ("REPOSITORIO", "PDF_OFICIAL", "OTRO") or "jstor.org" in dom:
        pdf_link = buscar_pdf_en_html(html_s, fin_u)
        if pdf_link:
            st_p, fin_p, ctype_p, bytes_p = http_get_cached(pdf_link, is_binary=True)
            if st_p == 200 and isinstance(bytes_p, bytes) and bytes_p[:4] == b"%PDF":
                txt_pdf, n_pages, bib = extraer_pdf_bytes(bytes_p)
                words = len(txt_pdf.split())
                logs.append({
                    "id_fuente": id_fuente, "estrategia": f"Repo_PDF_{tipo_acceso}", "url_intentada": pdf_link,
                    "url_final": fin_p, "http_status": 200, "metodo_extraccion": "PyMuPDF",
                    "num_paginas": n_pages, "num_palabras": words, "motivo_fallo": "OK_Repo_PDF" if words > 150 else "PDF_corto"
                })
                if words > 150:
                    return {
                        "texto": txt_pdf,
                        "bibliografia_extraida": bib,
                        "nivel_contenido": "texto_completo",
                        "metodo": "Repositorio_PDF (PyMuPDF)",
                        "paginas": n_pages,
                        "url_final": fin_p,
                        "licencia": "Open Access Repository"
                    }

    # 2. Extraer texto de la página HTML
    txt_html = extraer_html_texto(html_s, url=fin_u)
    words_h = len(txt_html.split())
    logs.append({
        "id_fuente": id_fuente, "estrategia": f"HTML_{tipo_acceso}", "url_intentada": url,
        "url_final": fin_u, "http_status": 200, "metodo_extraccion": "trafilatura/BS4",
        "num_paginas": 1, "num_palabras": words_h, "motivo_fallo": "OK_HTML" if words_h > 80 else "Texto_breve"
    })

    if tipo_acceso == "EDITORIAL":
        # Libros comerciales: su ficha web es un resumen/sinopsis editorial, no el libro entero
        if words_h >= 40:
            return {
                "texto": txt_html,
                "bibliografia_extraida": "",
                "nivel_contenido": "resumen_abstract",
                "metodo": "Ficha_Editorial_Publica (trafilatura)",
                "paginas": 1,
                "url_final": fin_u,
                "licencia": "Editorial (Sinopsis Pública)"
            }
        return None

    if words_h >= 400:
        cuerpo, bib = separar_bibliografia_final(txt_html)
        return {
            "texto": cuerpo,
            "bibliografia_extraida": bib,
            "nivel_contenido": "texto_completo",
            "metodo": f"HTML_Completo_{tipo_acceso} (trafilatura)",
            "paginas": 1,
            "url_final": fin_u,
            "licencia": "Acceso Abierto Web"
        }
    elif words_h >= 45:
        return {
            "texto": txt_html,
            "bibliografia_extraida": "",
            "nivel_contenido": "resumen_abstract",
            "metodo": f"Ficha_Resumen_{tipo_acceso} (trafilatura)",
            "paginas": 1,
            "url_final": fin_u,
            "licencia": "Ficha Pública Institucional"
        }

    return None

def obtener_datos_crudos_por_id():
    """
    Reconstruye los campos detallados de las matrices originales para F001..F094.
    """
    from fase1_inventario import BASE_DIR, limpiar_str, normalizar_doi, normalizar_titulo
    f_uss = os.path.join(BASE_DIR, "Matriz_bibliografica_FAE_autocuidado_transiciones_USS_2026 (1).xlsx")
    xls_uss = pd.ExcelFile(f_uss)
    df_trans = pd.read_excel(xls_uss, sheet_name='Transiciones y adopción')
    df_auto_uss = pd.read_excel(xls_uss, sheet_name='Matriz completa')
    df_prep_uss = pd.read_excel(xls_uss, sheet_name='USS preparación previa')

    items = []
    for idx, row in df_trans.iterrows():
        url = limpiar_str(row.get('Enlace comprobado', ''))
        doi = normalizar_doi(row.get('DOI', ''), url)
        items.append({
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
            "doi": doi
        })
    for idx, row in df_auto_uss.iterrows():
        amb = limpiar_str(row.get('Ámbito', ''))
        url = limpiar_str(row.get('Enlace comprobado', ''))
        doi = normalizar_doi(row.get('DOI', ''), url)
        items.append({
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
            "doi": doi
        })
    for idx, row in df_prep_uss.iterrows():
        url = limpiar_str(row.get('Enlace comprobado', ''))
        doi = normalizar_doi(row.get('DOI', ''), url)
        items.append({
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
            "doi": doi
        })

    manifest_94 = []
    seen_dois = {}
    seen_titles = {}
    for it in items:
        d = it["doi"]
        nt = normalizar_titulo(it["titulo"])
        if d and d in seen_dois:
            continue
        if nt and nt in seen_titles:
            continue
        pos = len(manifest_94)
        if d:
            seen_dois[d] = pos
        if nt:
            seen_titles[nt] = pos
        manifest_94.append(it)
    return {f"F{i:03d}": it for i, it in enumerate(manifest_94, 1)}

def ejecutar_fase2_y_3():
    df_man = pd.read_csv("manifiesto_fuentes_FAE.csv").fillna("")
    raw_by_id = obtener_datos_crudos_por_id()

    # Enriquecer F008 con F050 y F022 con F055 (fusión inter-matriz aprobada)
    logs = []
    resultados_manifiesto = []

    conteo_niveles = {"texto_completo": 0, "resumen_abstract": 0, "solo_metadatos": 0, "fusionada_duplicada": 0}

    for idx, row in df_man.iterrows():
        fid = row["id_fuente"]
        it_raw = raw_by_id[fid]
        tit = row["titulo"]
        aut = row["autor"]
        anio = str(row["anio"])
        doi = str(row["doi"]).strip()
        url_orig = str(row["url_original"]).strip()
        tipo_acc = str(row["tipo_acceso"]).strip()
        cat = str(row["categoria_sugerida"]).strip()

        # Verificar si es una de las 2 filas duplicadas inter-matriz (F050 -> F008, F055 -> F022)
        if fid == "F050":
            logs.append({
                "id_fuente": fid, "estrategia": "Deduplicacion_InterMatriz", "url_intentada": url_orig,
                "url_final": url_orig, "http_status": 200, "metodo_extraccion": "Fusionada_en_F008",
                "num_paginas": 0, "num_palabras": 0, "motivo_fallo": "Misma obra que F008 (UNICEF 2019)"
            })
            row_dict = row.to_dict()
            row_dict["nivel_contenido"] = "fusionada_en_F008"
            row_dict["url_final"] = url_orig
            row_dict["idioma"] = "es"
            row_dict["num_palabras"] = 0
            resultados_manifiesto.append(row_dict)
            conteo_niveles["fusionada_duplicada"] += 1
            continue

        if fid == "F055":
            logs.append({
                "id_fuente": fid, "estrategia": "Deduplicacion_InterMatriz", "url_intentada": url_orig,
                "url_final": "https://scielo.isciii.es/scielo.php?script=sci_arttext&pid=S1132-05592006000200006",
                "http_status": 200, "metodo_extraccion": "Fusionada_en_F022",
                "num_paginas": 0, "num_palabras": 0, "motivo_fallo": "Misma obra que F022 (Montserrat 2006)"
            })
            row_dict = row.to_dict()
            row_dict["nivel_contenido"] = "fusionada_en_F022"
            row_dict["url_final"] = url_orig
            row_dict["idioma"] = "es"
            row_dict["num_palabras"] = 0
            resultados_manifiesto.append(row_dict)
            conteo_niveles["fusionada_duplicada"] += 1
            continue

        # Si es F022, agregar el DOI de F055
        if fid == "F022" and not doi:
            doi = "10.4321/s1132-05592006000200006"

        # Si era GOOGLE_SCHOLAR, reemplazar por los datos resueltos en OpenAlex/Crossref
        if fid in RESOLVED_GOOGLE_SCHOLAR:
            resolved = RESOLVED_GOOGLE_SCHOLAR[fid]
            if resolved["doi"]:
                doi = resolved["doi"]
            url_orig = resolved["url_definitiva"]
            tipo_acc = resolved["tipo_acceso_nuevo"]

        print(f"[{fid}/F094] Procesando ({tipo_acc}): {aut[:28]} ({anio})...")
        adq = None

        # 1. NORMA_CHILE (BCN LeyChile)
        if tipo_acc == "NORMA_CHILE":
            m_norma = re.search(r'idNorma=(\d+)', url_orig)
            id_norma = m_norma.group(1) if m_norma else ""
            if id_norma:
                adq, st_bcn, u_bcn, msg_bcn = extraer_ley_bcn(id_norma, url_orig)
                logs.append({
                    "id_fuente": fid, "estrategia": "BCN_LeyChile_XML", "url_intentada": u_bcn,
                    "url_final": u_bcn, "http_status": st_bcn, "metodo_extraccion": "XML_Estructurado",
                    "num_paginas": adq["paginas"] if adq else 0,
                    "num_palabras": len(adq["texto"].split()) if adq else 0,
                    "motivo_fallo": msg_bcn
                })

        # 2. PUBMED
        elif tipo_acc == "PUBMED":
            m_pmid = re.search(r'(\d{6,9})', url_orig)
            pmid = m_pmid.group(1) if m_pmid else ""
            if pmid:
                adq = adquirir_pubmed(pmid, fid, logs)
                if adq and adq.get("doi_resuelto") and not doi:
                    doi = adq["doi_resuelto"]

        # 3. DOI (o con enlace directo a SciELO como F022)
        elif tipo_acc == "DOI":
            if "scielo.isciii.es" in url_orig:
                adq = adquirir_web_o_pdf_directo(url_orig, fid, "REPOSITORIO", logs, titulo=tit, autor=aut)
            if not adq and doi:
                adq = consultar_cascada_doi(doi, logs, fid)
            # Si aún no hay texto completo y la URL original era un PDF directo (ej. F020 ujaen)
            if (not adq or adq["nivel_contenido"] != "texto_completo") and "doi.org" not in url_orig:
                adq_alt = adquirir_web_o_pdf_directo(url_orig, fid, "REPOSITORIO", logs, titulo=tit, autor=aut)
                if adq_alt and (not adq or adq_alt["nivel_contenido"] == "texto_completo"):
                    adq = adq_alt

        # 4. PDF_OFICIAL, REPOSITORIO, EDITORIAL, OTRO
        else:
            adq = adquirir_web_o_pdf_directo(url_orig, fid, tipo_acc, logs, titulo=tit, autor=aut)

        # Síntesis estructurada de la matriz (siempre se conserva como ficha verificada)
        ficha_matriz = (
            f"Referencia: {tit}\n"
            f"Autor/Institución: {aut} ({anio}) | País: {it_raw.get('pais', '')}\n"
            f"Sección: {it_raw.get('seccion', '')}\n"
            f"Objetivo / Aporte: {it_raw.get('objetivo', '')}\n"
            f"Muestra y Metodología: {it_raw.get('muestra', '')} | {it_raw.get('metodologia', '')}\n"
            f"Hallazgos y Bienestar: {it_raw.get('hallazgos', '')}\n"
            f"Burnout / Trauma Secundario: {it_raw.get('burnout', '')}\n"
            f"Recomendaciones Prácticas FAE: {it_raw.get('recomendaciones', '')}"
        ).strip()

        if adq and adq.get("texto"):
            nivel = adq["nivel_contenido"]
            texto_principal = adq["texto"]
            metodo = adq["metodo"]
            paginas = adq.get("paginas", 1)
            url_final = adq.get("url_final", url_orig)
            licencia = adq.get("licencia", "Verificada")
            bib_extra = adq.get("bibliografia_extraida", "")
        else:
            nivel = "solo_metadatos"
            texto_principal = ""
            metodo = "Solo_Ficha_Matriz_Original"
            paginas = 0
            url_final = url_orig
            licencia = "Metadatos Bibliográficos"
            bib_extra = ""

        conteo_niveles[nivel] = conteo_niveles.get(nivel, 0) + 1
        idioma = detectar_idioma_seguro(texto_principal if texto_principal else tit)
        num_palabras = len(texto_principal.split()) if texto_principal else len(ficha_matriz.split())

        # Guardar archivo limpio por fuente en textos_extraidos/
        doc_record = {
            "id_fuente": fid,
            "categoria_id": cat,
            "seccion": it_raw.get("seccion", ""),
            "titulo": tit,
            "autores": aut,
            "anio": anio,
            "pais": it_raw.get("pais", ""),
            "doi": doi,
            "url_original": row["url_original"],
            "url_final": url_final,
            "tipo_acceso": tipo_acc,
            "metodo_extraccion": metodo,
            "licencia_o_condicion": licencia,
            "idioma": idioma,
            "nivel_contenido": nivel,
            "num_paginas": paginas,
            "num_palabras_texto_extraido": len(texto_principal.split()) if texto_principal else 0,
            "origenes_matriz": row["origen_matriz"].split(";"),
            "ficha_bibliografica_matriz": ficha_matriz,
            "texto_extraido": texto_principal,
            "bibliografia_documento": bib_extra
        }

        with open(os.path.join(TEXTOS_DIR, f"{fid}.json"), "w", encoding="utf-8") as fj:
            json.dump(doc_record, fj, ensure_ascii=False, indent=2)

        with open(os.path.join(TEXTOS_DIR, f"{fid}.txt"), "w", encoding="utf-8") as ft:
            ft.write(f"=== FUENTE {fid} | CATEGORÍA: {cat} | NIVEL: {nivel} | IDIOMA: {idioma} ===\n")
            ft.write(f"TÍTULO: {tit}\nAUTOR: {aut} ({anio})\nDOI: {doi}\nURL: {url_final}\n\n")
            ft.write("--- FICHA BIBLIOGRÁFICA DE MATRIZ ---\n")
            ft.write(ficha_matriz + "\n\n")
            if texto_principal:
                ft.write(f"--- CONTENIDO EXTRAÍDO ({nivel.upper()}) ---\n")
                ft.write(texto_principal + "\n")

        row_dict = row.to_dict()
        row_dict["doi"] = doi
        row_dict["url_final"] = url_final
        row_dict["tipo_acceso"] = tipo_acc
        row_dict["nivel_contenido"] = nivel
        row_dict["metodo_extraccion"] = metodo
        row_dict["idioma"] = idioma
        row_dict["num_paginas"] = paginas
        row_dict["num_palabras"] = num_palabras
        resultados_manifiesto.append(row_dict)

    # Guardar log_adquisicion.csv y manifiesto_fuentes_FAE.csv actualizado
    df_logs = pd.DataFrame(logs)
    df_logs.to_csv("log_adquisicion.csv", index=False, encoding="utf-8")

    df_out = pd.DataFrame(resultados_manifiesto)
    df_out.to_csv("manifiesto_fuentes_FAE.csv", index=False, encoding="utf-8")

    print("\n=====================================================================")
    print("RESUMEN FASES 2 Y 3 COMPLETADO:")
    print(f"  - Total filas en manifiesto: {len(df_out)}")
    for k, v in conteo_niveles.items():
        print(f"  - {k}: {v}")
    print(f"  - Intentos registrados en log_adquisicion.csv: {len(df_logs)}")
    print("=====================================================================")

if __name__ == "__main__":
    ejecutar_fase2_y_3()
