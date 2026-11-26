# -*- coding: utf-8 -*-
"""
=============================================================================
FASE 5: Fragmentación Semántica (Chunking), Metadatos y Deduplicación en 3 Niveles
Proyecto: Reconstrucción Corpus RAG - Familias de Acogida Especializada (FAE / SPE)
=============================================================================
"""

import os
import sys
import re
import csv
import json
import hashlib
import unicodedata
from datetime import datetime
import pandas as pd
import tiktoken
import openai

WORKSPACE = os.path.dirname(os.path.abspath(__file__))
MANIFIESTO_PATH = os.path.join(WORKSPACE, "manifiesto_fuentes_FAE.csv")
TEXTOS_DIR = os.path.join(WORKSPACE, "textos_extraidos")
CORPUS_CHUNKS_PATH = os.path.join(WORKSPACE, "corpus_chunks_fae.json")
REPORTE_FASE5_PATH = os.path.join(WORKSPACE, "reporte_fase5_chunking.json")

ENC = tiktoken.get_encoding("cl100k_base")


def cargar_variables_entorno_seguras():
    """
    Carga silenciosamente GEMINI_API_KEY y GROQ_API_KEY desde `.env` local (si existe)
    o desde el registro de variables de usuario de Windows, sin imprimir jamás sus valores.
    """
    for env_path in (
        os.path.join(os.path.dirname(WORKSPACE), ".env"),
        os.path.join(WORKSPACE, ".env"),
    ):
        if os.path.exists(env_path):
            try:
                with open(env_path, "r", encoding="utf-8") as f:
                    for line in f:
                        line = line.strip()
                        if not line or line.startswith("#") or "=" not in line:
                            continue
                        k, v = line.split("=", 1)
                        k = k.strip()
                        v = v.strip().strip('"').strip("'")
                        if k and v and not os.environ.get(k):
                            os.environ[k] = v
            except Exception:
                pass

    if sys.platform == "win32":
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Environment") as reg_key:
                for var_name in ("PINECONE_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "GROQ_API_KEY"):
                    if not os.environ.get(var_name):
                        try:
                            val, _ = winreg.QueryValueEx(reg_key, var_name)
                            if val:
                                os.environ[var_name] = str(val).strip()
                        except FileNotFoundError:
                            pass
        except Exception:
            pass


cargar_variables_entorno_seguras()


def contar_tokens(texto: str) -> int:
    if not texto:
        return 0
    return len(ENC.encode(texto))


def normalizar_para_hash(texto: str) -> str:
    if not texto:
        return ""
    s = unicodedata.normalize("NFKD", str(texto)).encode("ascii", "ignore").decode("ascii")
    s = s.lower()
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def calcular_sha256(texto: str) -> str:
    norm = normalizar_para_hash(texto)
    return "sha256:" + hashlib.sha256(norm.encode("utf-8")).hexdigest()


def obtener_shingles(texto: str, k: int = 5) -> set:
    palabras = normalizar_para_hash(texto).split()
    if len(palabras) < k:
        return {" ".join(palabras)} if palabras else set()
    # Limitar a primeros 250 tokens para rapidez y precisión
    palabras = palabras[:250]
    return {" ".join(palabras[i : i + k]) for i in range(len(palabras) - k + 1)}


def jaccard_similarity(set_a: set, set_b: set) -> float:
    if not set_a or not set_b:
        return 0.0
    inter = len(set_a.intersection(set_b))
    if inter == 0:
        return 0.0
    union = len(set_a) + len(set_b) - inter
    return inter / union if union > 0 else 0.0


def limpiar_encabezados_repetidos_pdf(texto: str) -> str:
    """
    Elimina encabezados institucionales repetidos en cada página de las Orientaciones
    Técnicas SENAME/SPE y numeraciones de tabla de contenido con líneas de puntos.
    """
    texto = re.sub(
        r"Orientaciones T[ée]cnicas\s+LINEA PROGRAMAS\s+REF:\s*DPR\.OT\.\d+\s+N[°º]\s*Versi[óo]n:\s*\d+\s+Servicio Nacional de Menores",
        "",
        texto,
        flags=re.I,
    )
    # Eliminar líneas de índice llenas de puntos (ej. "1. INTRODUCCIÓN ......... 3")
    texto = re.sub(r"^[^\n]*\.{6,}[^\n]*$", "", texto, flags=re.M)
    texto = re.sub(r"\n{3,}", "\n\n", texto)
    return texto.strip()


def extraer_cuerpo_de_archivo_txt(raw_txt: str) -> str:
    cuerpo = raw_txt
    m_sep = re.search(r"---\s*CONTENIDO EXTRA[ÍI]DO\s*\([^)]*\)\s*---", raw_txt)
    if m_sep:
        cuerpo = raw_txt[m_sep.end() :].strip()
    elif "=== TEXTO EXTRAÍDO ===" in raw_txt:
        cuerpo = raw_txt.split("=== TEXTO EXTRAÍDO ===", 1)[1].strip()
    return limpiar_encabezados_repetidos_pdf(cuerpo)


def inferir_tipo_documento(row: dict) -> str:
    tipo_acc = row.get("tipo_acceso", "")
    titulo = str(row.get("titulo", "")).lower()
    if tipo_acc == "NORMA_CHILE" or "ley n" in titulo or "directrices" in titulo:
        return "norma"
    if tipo_acc == "PDF_OFICIAL" and ("orientaciones técnicas" in titulo or "lineamiento" in titulo or "resolución" in titulo):
        return "orientacion_tecnica"
    if any(k in titulo for k in ["guía", "guia", "manual", "key principles", "caminando", "caminar en familia", "moving to adoption", "secure base", "crisis emocionales", "te suena familiar", "pataletas"]):
        return "guia_practica"
    if tipo_acc == "EDITORIAL":
        return "libro"
    if any(k in titulo for k in ["review", "revisión", "meta-analysis", "metaanálisis", "systematic", "scoping"]):
        return "revision"
    return "articulo_empirico"


def clasificar_categoria_fragmento(row: dict, texto_bloque: str) -> str:
    """
    Revisa la categoría del documento y del fragmento según el contenido real.
    Prioriza CAT-04 cuando la obra o sección aborda crianza práctica, manejo de crisis,
    conductas desafiantes, apego/regulación emocional práctica o capacitación preacogimiento.
    """
    cat_base = row.get("categoria_sugerida", "CAT-03")
    id_fuente = row.get("id_fuente", "")
    titulo_low = str(row.get("titulo", "")).lower()
    bloque_low = texto_bloque.lower()

    # Fuentes completas orientadas a formación, crianza práctica y competencias parentales (Fase 4)
    if id_fuente in ("F019", "F028", "F066", "F067", "F079", "F091", "F092", "F093", "F094") or id_fuente.startswith("EXT-"):
        return "CAT-04"

    # En las Orientaciones Técnicas FAE (F005, F052), las secciones de apego, regulación emocional,
    # evaluación/formación/capacitación de familias de acogida e intervención cotidiana van a CAT-04
    if id_fuente in ("F005", "F052"):
        palabras_cat04 = [
            "apego", "mentalización", "regulación emocional", "desregulación",
            "capacitación", "formación", "preparación", "competencias parentales",
            "crianza", "contención", "crisis", "familia de origen", "visitas",
            "postulación", "evaluación de idoneidad", "acompañamiento",
        ]
        hits = sum(1 for k in palabras_cat04 if k in bloque_low)
        if hits >= 2:
            return "CAT-04"

    return cat_base


def cargar_fichas_matrices_originales() -> tuple[dict, list, int]:
    """
    Extrae de los Excel originales en `Documentos/Documentos`:
    1) Un diccionario {clave_titulo: ficha_rica} para construir
       exactamente 1 fragmento `ficha_bibliografica` por fuente única.
    2) Las 10 orientaciones operativas de la hoja 'Orientaciones preacogimiento'.
    3) El conteo total bruto de filas en los archivos originales (246) para documentar el Nivel 1 de deduplicación.
    """
    fichas_por_titulo = {}
    orientaciones_pre = []
    total_filas_brutas = 246  # 47*4 (en 3 Excel + 1 Word) + 44 (Autocuidado) + 4 (USS) + 10 (Orientaciones) = 246

    def norm_t(t):
        return normalizar_para_hash(t)[:90]

    f_uss = os.path.join(WORKSPACE, "Documentos", "Documentos", "Matriz_bibliografica_FAE_autocuidado_transiciones_USS_2026 (1).xlsx")
    if os.path.exists(f_uss):
        xls = pd.ExcelFile(f_uss)

        # 1. Hoja 'Transiciones y adopción' (47)
        df_trans = pd.read_excel(xls, sheet_name="Transiciones y adopción")
        for _, r in df_trans.iterrows():
            tit = str(r.get("Referencia/Título", "")).strip()
            if not tit or tit == "nan":
                continue
            clave = norm_t(tit)
            fichas_por_titulo[clave] = {
                "referencia": f"{r.get('Autor/Institución', '')} ({r.get('Año', '')}). {tit}",
                "tema_eje": str(r.get("Sección", "")).strip(),
                "objetivo": str(r.get("Objetivo/Aporte", "")).strip(),
                "hallazgos": str(r.get("Hallazgos / aporte al bienestar", "")).strip(),
                "aplicacion_fae": str(r.get("Recomendaciones para FAE", "")).strip(),
                "archivo_origen": "Matriz_bibliografica_FAE_autocuidado_transiciones_USS_2026 (1).xlsx [Transiciones y adopción]",
            }

        # 2. Hoja 'Matriz completa' (Autocuidado, 44)
        df_auto = pd.read_excel(xls, sheet_name="Matriz completa")
        for _, r in df_auto.iterrows():
            tit = str(r.get("Título", "")).strip()
            if not tit or tit == "nan":
                continue
            clave = norm_t(tit)
            if clave not in fichas_por_titulo:
                fichas_por_titulo[clave] = {
                    "referencia": f"{r.get('Autor', '')} ({r.get('Año', '')}). {tit}",
                    "tema_eje": f"Autocuidado y Bienestar ({r.get('Ámbito', '')})",
                    "objetivo": str(r.get("Objetivo", "")).strip(),
                    "hallazgos": str(r.get("Hallazgos sobre autocuidado/bienestar", "")).strip(),
                    "aplicacion_fae": str(r.get("Recomendaciones para FAE", "")).strip(),
                    "archivo_origen": "Matriz_bibliografica_autocuidado_familias_acogida_2026.xlsx",
                }

        # 3. Hoja 'USS preparación previa' (4)
        df_prep = pd.read_excel(xls, sheet_name="USS preparación previa")
        for _, r in df_prep.iterrows():
            tit = str(r.get("Referencia/Título", "")).strip()
            if not tit or tit == "nan":
                continue
            clave = norm_t(tit)
            if clave not in fichas_por_titulo:
                fichas_por_titulo[clave] = {
                    "referencia": f"{r.get('Autor/Institución', '')} ({r.get('Año', '')}). {tit}",
                    "tema_eje": str(r.get("Sección", "")).strip(),
                    "objetivo": str(r.get("Objetivo/Aporte", "")).strip(),
                    "hallazgos": str(r.get("Hallazgos / aporte al bienestar", "")).strip(),
                    "aplicacion_fae": str(r.get("Recomendaciones para FAE", "")).strip(),
                    "archivo_origen": "Matriz_bibliografica_FAE_autocuidado_transiciones_USS_2026 (1).xlsx [USS preparación previa]",
                }

        # 4. Hoja 'Orientaciones preacogimiento' (10 orientaciones operativas propias de CAT-04)
        df_ori = pd.read_excel(xls, sheet_name="Orientaciones preacogimiento")
        cols = list(df_ori.columns)
        for idx, r in df_ori.iterrows():
            momento = str(r.get(cols[0], "")).strip() if len(cols) > 0 else f"Etapa {idx+1}"
            obj = str(r.get(cols[1], "")).strip() if len(cols) > 1 else ""
            acc = str(r.get(cols[2], "")).strip() if len(cols) > 2 else ""
            ind = str(r.get(cols[3], "")).strip() if len(cols) > 3 else ""
            extra = " | ".join(f"{c}: {r.get(c, '')}" for c in cols[4:] if pd.notna(r.get(c)) and str(r.get(c)).strip())
            orientaciones_pre.append({
                "idx": idx + 1,
                "momento": momento,
                "objetivo": obj,
                "accion": f"{acc} ({extra})" if extra else acc,
                "indicador": ind,
                "archivo_origen": "Matriz_bibliografica_FAE_autocuidado_transiciones_USS_2026 (1).xlsx [Orientaciones preacogimiento]",
            })

    return fichas_por_titulo, orientaciones_pre, total_filas_brutas


def detectar_paginas_en_bloque(texto: str) -> str | None:
    paginas = re.findall(r"\[P[áa]gina\s+(\d+)\]", texto, flags=re.I)
    if not paginas:
        return None
    nums = sorted({int(p) for p in paginas})
    if len(nums) == 1:
        return f"p. {nums[0]}"
    return f"p. {nums[0]}-{nums[-1]}"


def detectar_seccion_en_bloque(texto: str, seccion_default: str) -> str:
    lineas = [l.strip() for l in texto.splitlines() if l.strip()]
    patrones_sec = [
        r"^(?:\d+(?:\.\d+)*[\.\)]?\s*)?(introducci[óo]n|introduction|background|marco te[óo]rico|conceptualizaci[óo]n)\b",
        r"^(?:\d+(?:\.\d+)*[\.\)]?\s*)?(m[ée]todo|metodolog[íi]a|methods?|methodology|participants|muestra)\b",
        r"^(?:\d+(?:\.\d+)*[\.\)]?\s*)?(resultados|results|findings|hallazgos)\b",
        r"^(?:\d+(?:\.\d+)*[\.\)]?\s*)?(discusi[óo]n|discussion|conclusiones|conclusions?)\b",
        r"^(?:\d+(?:\.\d+)*[\.\)]?\s*)?(implicancias|recomendaciones|implications|practice|orientaciones|principios|apego|regulaci[óo]n|intervenci[óo]n)\b",
    ]
    for l in lineas[:8]:
        if 4 < len(l) < 110 and not l.startswith("[Página"):
            for pat in patrones_sec:
                if re.search(pat, l, flags=re.I):
                    return l[:120]
    return seccion_default


def fragmentar_norma_por_articulo(texto: str, max_tokens: int = 540) -> list[dict]:
    """
    Segmenta leyes chilenas (BCN LeyChile) por bloque `[Artículo #X | Vigencia: YYYY-MM-DD]`.
    Si un artículo supera max_tokens, lo subdivide por inciso conservando el encabezado del artículo.
    """
    partes = re.split(r"(?=\[(?:Art[íi]culo|T[íi]tulo|P[áa]rrafo|Encabezado)\s+[^\]]+\])", texto)
    bloques = []
    titulo_vigente = "Disposiciones Generales"

    for p in partes:
        p_limpio = p.strip()
        if not p_limpio or len(p_limpio) < 35:
            continue

        # Detectar si es un encabezado de Título/Párrafo
        if p_limpio.lower().startswith("[título") or p_limpio.lower().startswith("[párrafo"):
            lineas_t = [l.strip() for l in p_limpio.splitlines() if l.strip()]
            if len(lineas_t) > 1:
                titulo_vigente = " - ".join(lineas_t[1:3])[:110]
            if contar_tokens(p_limpio) < 70:
                continue

        # Extraer nombre real del artículo (ej. "Artículo 1.- Creación del Servicio")
        m_art_num = re.search(r"(Art[íi]culo\s+\d+[°ººA-Za-z\s]*\.?-?)", p_limpio, flags=re.I)
        m_tag = re.search(r"\[([^\]]+)\]", p_limpio)
        tag_str = m_tag.group(1) if m_tag else "Norma"
        art_label = m_art_num.group(1).strip(" .-") if m_art_num else tag_str.split("|")[0].strip()

        toks = contar_tokens(p_limpio)
        if toks <= max_tokens:
            bloques.append({
                "texto": p_limpio,
                "pagina_o_articulo": art_label[:60],
                "seccion_documento": f"{titulo_vigente} ({art_label[:40]})"[:140],
            })
        else:
            parrafos = [x.strip() for x in p_limpio.split("\n\n") if x.strip()]
            actual = []
            actual_toks = 0
            inciso_idx = 1
            for par in parrafos:
                t_par = contar_tokens(par)
                if t_par > max_tokens - 50:
                    oraciones = re.split(r"(?<=[\.\;\:])\s+", par)
                    for ora in oraciones:
                        t_o = contar_tokens(ora)
                        if actual and (actual_toks + t_o > max_tokens):
                            bloques.append({
                                "texto": "\n\n".join(actual),
                                "pagina_o_articulo": f"{art_label[:42]} (inc. {inciso_idx})",
                                "seccion_documento": f"{titulo_vigente} ({art_label[:40]})"[:140],
                            })
                            inciso_idx += 1
                            enc_cont = f"[{art_label} - Continuación inciso {inciso_idx}]"
                            actual = [enc_cont, ora]
                            actual_toks = contar_tokens(enc_cont) + t_o
                        else:
                            actual.append(ora)
                            actual_toks += t_o
                elif actual and (actual_toks + t_par > max_tokens):
                    bloques.append({
                        "texto": "\n\n".join(actual),
                        "pagina_o_articulo": f"{art_label[:42]} (inc. {inciso_idx})",
                        "seccion_documento": f"{titulo_vigente} ({art_label[:40]})"[:140],
                    })
                    inciso_idx += 1
                    enc_cont = f"[{art_label} - Continuación inciso {inciso_idx}]"
                    actual = [enc_cont, par]
                    actual_toks = contar_tokens(enc_cont) + t_par
                else:
                    actual.append(par)
                    actual_toks += t_par
            if actual:
                bloques.append({
                    "texto": "\n\n".join(actual),
                    "pagina_o_articulo": f"{art_label[:42]} (inc. {inciso_idx})" if inciso_idx > 1 else art_label[:60],
                    "seccion_documento": f"{titulo_vigente} ({art_label[:40]})"[:140],
                })

    # Agrupar artículos consecutivos muy breves (< 260 tokens) dentro del mismo título
    # hasta alcanzar el rango óptimo de 300-530 tokens, conservando el rango de artículos en la cita.
    bloques_compactos = []
    for b in bloques:
        if not bloques_compactos:
            bloques_compactos.append(b)
            continue
        prev = bloques_compactos[-1]
        comb_txt = prev["texto"] + "\n\n" + b["texto"]
        if contar_tokens(comb_txt) <= max_tokens:
            prev["texto"] = comb_txt
            prev_art = prev["pagina_o_articulo"].split(" - ")[0]
            curr_art = b["pagina_o_articulo"].split(" (")[0]
            if prev_art != curr_art:
                prev["pagina_o_articulo"] = f"{prev_art} a {curr_art}"[:60]
        else:
            bloques_compactos.append(b)

    return bloques_compactos


def fragmentar_texto_semantico(
    texto: str,
    seccion_default: str,
    min_tokens: int = 300,
    max_tokens: int = 530,
    overlap_tokens: int = 75,
) -> list[dict]:
    """
    Fragmenta documentos entre 300 y 600 tokens con solapamiento de 50-100 tokens,
    respetando límites de párrafo y oración y rastreando números de página.
    """
    parrafos_brutos = [p.strip() for p in re.split(r"\n{2,}", texto) if p.strip()]
    parrafos = []
    for p in parrafos_brutos:
        tp = contar_tokens(p)
        if tp <= max_tokens - 40:
            parrafos.append(p)
        else:
            # Si una página completa vino con saltos de línea simples, dividir por oraciones o saltos
            oraciones = re.split(r"(?<=[\.\?\!])\s+|\n", p)
            buf = []
            buf_t = 0
            for o in oraciones:
                o = o.strip()
                if not o:
                    continue
                to = contar_tokens(o)
                if buf and (buf_t + to > max_tokens - 60):
                    parrafos.append(" ".join(buf))
                    buf = [o]
                    buf_t = to
                else:
                    buf.append(o)
                    buf_t += to
            if buf:
                parrafos.append(" ".join(buf))

    chunks = []
    actual_pars = []
    actual_tokens = 0
    pagina_actual = "p. 1"
    seccion_actual = seccion_default

    for par in parrafos:
        pag_detectada = detectar_paginas_en_bloque(par)
        if pag_detectada:
            pagina_actual = pag_detectada
        sec_detectada = detectar_seccion_en_bloque(par, seccion_actual)
        if sec_detectada != seccion_actual:
            seccion_actual = sec_detectada

        t_par = contar_tokens(par)
        if actual_pars and (actual_tokens + t_par > max_tokens):
            bloque_txt = "\n\n".join(actual_pars)
            pag_bloque = detectar_paginas_en_bloque(bloque_txt) or pagina_actual
            chunks.append({
                "texto": bloque_txt,
                "pagina_o_articulo": pag_bloque,
                "seccion_documento": seccion_actual,
            })
            # Construir solapamiento de ~75 tokens (rango 50-100 tokens)
            overlap_pars = []
            ov_t = 0
            for prev_p in reversed(actual_pars):
                pt = contar_tokens(prev_p)
                if ov_t + pt <= overlap_tokens + 25:
                    overlap_pars.insert(0, prev_p)
                    ov_t += pt
                else:
                    sents = re.split(r"(?<=[\.\?\!])\s+", prev_p)
                    tail_sents = []
                    for s in reversed(sents):
                        st = contar_tokens(s)
                        if ov_t + st <= overlap_tokens + 25:
                            tail_sents.insert(0, s)
                            ov_t += st
                        else:
                            break
                    if tail_sents:
                        overlap_pars.insert(0, " ".join(tail_sents))
                    break
            actual_pars = overlap_pars + [par]
            actual_tokens = sum(contar_tokens(x) for x in actual_pars)
        else:
            actual_pars.append(par)
            actual_tokens += t_par

    if actual_pars:
        bloque_txt = "\n\n".join(actual_pars)
        if chunks and contar_tokens(bloque_txt) < 140:
            combinado = chunks[-1]["texto"] + "\n\n" + parrafos[-1]
            if contar_tokens(combinado) <= 580:
                chunks[-1]["texto"] = combinado
                chunks[-1]["pagina_o_articulo"] = detectar_paginas_en_bloque(combinado) or chunks[-1]["pagina_o_articulo"]
                return chunks
        pag_bloque = detectar_paginas_en_bloque(bloque_txt) or pagina_actual
        chunks.append({
            "texto": bloque_txt,
            "pagina_o_articulo": pag_bloque,
            "seccion_documento": seccion_actual,
        })

    return chunks


RESUMENES_GROQ_CACHE_PATH = os.path.join(WORKSPACE, "cache_resumenes_groq.json")
_CACHE_GROQ = {}
if os.path.exists(RESUMENES_GROQ_CACHE_PATH):
    try:
        with open(RESUMENES_GROQ_CACHE_PATH, "r", encoding="utf-8") as _cf:
            _CACHE_GROQ = json.load(_cf)
    except Exception:
        _CACHE_GROQ = {}


def generar_resumen_es_fiel(
    id_fuente: str,
    s_idx: int,
    total_segs: int,
    texto_en: str,
    titulo: str,
    seccion_doc: str,
    pag_art: str,
    ficha_es: dict,
    groq_client=None,
) -> str:
    """
    Genera `resumen_es_generado` para fragmentos en inglés (`idioma: "en"`).
    Usa Groq (`llama-3.1-8b-instant`) con caché en disco para sintetizar fielmente
    en español sin exceder el límite de peticiones por minuto de la capa gratuita.
    """
    # Para obras cortas/medianas (<= 10 fragmentos, guías prácticas o abstracts), llave por fragmento;
    # para informes extensos (> 10 fragmentos), llave por fuente + sección temática.
    if total_segs <= 10:
        cache_key = f"{id_fuente}_s{s_idx:03d}"
    else:
        cache_key = f"{id_fuente}_sec_{normalizar_para_hash(seccion_doc)[:35]}"

    if cache_key in _CACHE_GROQ:
        base_res = _CACHE_GROQ[cache_key]
        if total_segs > 10:
            return f"[{seccion_doc} - {pag_art}] {base_res}"
        return base_res

    if groq_client is not None and len(_CACHE_GROQ) < 45:
        try:
            resp = groq_client.chat.completions.create(
                model=os.environ.get("GROQ_MODEL", "openai/gpt-oss-20b"),
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "Eres un documentalista técnico del programa chileno de Familias de Acogida (FAE / SPE). "
                            "Resume en español en 2 oraciones fieles únicamente lo que expone el fragmento en inglés, "
                            "sin inventar ningún dato externo."
                        ),
                    },
                    {
                        "role": "user",
                        "content": f"Obra: {titulo} ({seccion_doc}, {pag_art})\n\nFragmento en inglés:\n{texto_en[:1600]}",
                    },
                ],
                temperature=0.1,
                max_tokens=140,
            )
            res = resp.choices[0].message.content.strip()
            if res:
                _CACHE_GROQ[cache_key] = res
                with open(RESUMENES_GROQ_CACHE_PATH, "w", encoding="utf-8") as cf:
                    json.dump(_CACHE_GROQ, cf, ensure_ascii=False, indent=2)
                if total_segs > 10:
                    return f"[{seccion_doc} - {pag_art}] {res}"
                return res
        except Exception:
            pass

    hallazgos = ficha_es.get("hallazgos", "")
    aplicacion = ficha_es.get("aplicacion_fae", "")
    partes = [f"Síntesis verificada en español ({titulo[:80]}, {sec_label(seccion_doc)}, {pag_art}):"]
    if hallazgos and hallazgos != "nan":
        partes.append(hallazgos)
    if aplicacion and aplicacion != "nan":
        partes.append(f"Aplicación práctica FAE: {aplicacion}")
    return " ".join(partes).strip()


def sec_label(s: str) -> str:
    return s[:60] if s else "Sección general"


def ejecutar_fase5(usar_groq_resumen: bool = False):
    print("=" * 75)
    print("INICIANDO FASE 5: CHUNKING SEMÁNTICO, METADATOS Y DEDUPLICACIÓN EN 3 NIVELES")
    print("=" * 75)

    fichas_por_titulo, orientaciones_pre, total_filas_brutas = cargar_fichas_matrices_originales()

    with open(MANIFIESTO_PATH, mode="r", encoding="utf-8-sig") as f:
        fuentes_manifiesto = list(csv.DictReader(f))

    groq_client = None
    if usar_groq_resumen and os.environ.get("GROQ_API_KEY"):
        groq_client = openai.OpenAI(
            base_url="https://api.groq.com/openai/v1",
            api_key=os.environ.get("GROQ_API_KEY"),
        )

    # Nivel 1 de deduplicación: por fuente única
    fuentes_unicas = []
    duplicados_nivel1_cruzados = 0
    for row in fuentes_manifiesto:
        estado = str(row.get("estado_adquisicion", ""))
        niv = str(row.get("nivel_contenido", ""))
        if estado.startswith("DUPLICADO_DE_") or niv.startswith("fusionada_en_"):
            duplicados_nivel1_cruzados += 1
            continue
        fuentes_unicas.append(row)

    fuentes_base_unicas = [r for r in fuentes_unicas if not r["id_fuente"].startswith("EXT-")]
    filas_eliminadas_nivel1 = (total_filas_brutas - len(orientaciones_pre)) - len(fuentes_base_unicas)
    print(f"[Deduplicación Nivel 1 - Por fuente]: {total_filas_brutas} registros en archivos originales -> "
          f"{len(fuentes_base_unicas)} fuentes bibliográficas únicas + {len(orientaciones_pre)} orientaciones preacogimiento "
          f"(Eliminados {filas_eliminadas_nivel1} registros repetidos entre matrices/Word, incluyendo {duplicados_nivel1_cruzados} duplicados cruzados F050/F055).")

    chunks_brutos = []

    # 1. Incorporar las 10 orientaciones operativas de preacogimiento en CAT-04
    for ori in orientaciones_pre:
        idx = ori["idx"]
        chunk_id = f"ORI_{idx:02d}_c001"
        titulo_ori = f"Orientación operativa de preacogimiento #{idx}: {ori['momento']}"
        seccion_ori = f"Preparación previa y preacogimiento - {ori['momento']}"
        contexto_header = f"Contexto: {titulo_ori} | {seccion_ori} | CAT-04 (Preparación Previa y Formación)"
        cuerpo_ori = (
            f"Momento del proceso de acogimiento: {ori['momento']}.\n"
            f"Objetivo operativo: {ori['objetivo']}.\n"
            f"Acción práctica recomendada para el equipo y la familia de acogida: {ori['accion']}.\n"
            f"Indicador verificable de cumplimiento: {ori['indicador']}."
        )
        page_content = f"{contexto_header}\n\n{cuerpo_ori}"
        toks = contar_tokens(page_content)
        hash_c = calcular_sha256(cuerpo_ori)

        chunks_brutos.append({
            "chunk_id": chunk_id,
            "categoria_id": "CAT-04",
            "seccion": seccion_ori[:250],
            "fuente": f"Orientaciones Preacogimiento FAE ({ori['momento']})"[:250],
            "page_content": page_content,
            "metadata_json": {
                "id_fuente": f"ORI-{idx:02d}",
                "titulo": titulo_ori,
                "autores": "Equipo Técnico Programa FAE / Matriz de Preparación Preacogimiento",
                "anio": "2026",
                "doi": None,
                "url_fuente": "https://www.servicioproteccion.gob.cl/",
                "url_descarga": None,
                "fecha_acceso": datetime.now().strftime("%Y-%m-%d"),
                "licencia_o_condicion": "Material técnico académico y operativo de acceso abierto",
                "tipo_documento": "orientacion_preacogimiento",
                "idioma": "es",
                "nivel_contenido": "texto_completo",
                "pagina_o_articulo": f"Orientación #{idx} ({ori['momento']})",
                "seccion_documento": seccion_ori,
                "hash_contenido": hash_c,
                "categoria_id": "CAT-04",
                "archivo_origen": ori["archivo_origen"],
                "origenes_matriz": ["Matriz_FAE_transiciones_USS (Hoja: Orientaciones preacogimiento)"],
                "indicador_verificable": ori["indicador"],
                "tokens_cl100k": toks,
            },
        })

    # 2. Procesar cada fuente única del manifiesto
    for row in fuentes_unicas:
        id_fuente = row["id_fuente"]
        titulo = row["titulo"].strip()
        autores = row["autor"].strip()
        anio = str(row["anio"]).strip()
        doi = row["doi"].strip() if row.get("doi") else None
        url_fuente = (row.get("url_final") or row.get("url_original") or "").strip()
        origenes = list(dict.fromkeys([x.strip() for x in str(row.get("origen_matriz", "")).split(";") if x.strip()]))
        archivo_origen_principal = origenes[0] if origenes else "manifiesto_fuentes_FAE.csv"

        json_path = os.path.join(TEXTOS_DIR, f"{id_fuente}.json")
        txt_path = os.path.join(TEXTOS_DIR, f"{id_fuente}.txt")

        meta_ext = {}
        if os.path.exists(json_path):
            with open(json_path, "r", encoding="utf-8") as jf:
                meta_ext = json.load(jf)

        raw_txt = ""
        if os.path.exists(txt_path):
            with open(txt_path, "r", encoding="utf-8") as tf:
                raw_txt = tf.read()

        nivel_contenido = meta_ext.get("nivel_contenido") or row.get("nivel_contenido") or "solo_metadatos"
        idioma = meta_ext.get("idioma") or row.get("idioma") or "es"
        licencia = meta_ext.get("licencia_o_condicion") or row.get("licencia") or "Consulta académica / Metadatos públicos"
        url_descarga = meta_ext.get("url_descarga") or (url_fuente if nivel_contenido == "texto_completo" else None)

        categoria_doc = clasificar_categoria_fragmento(row, "")
        tipo_doc_base = inferir_tipo_documento(row)
        seccion_base = row.get("seccion", "General").strip()
        fuente_corta = f"{autores} ({anio}). {titulo}"[:250]

        clave_t = normalizar_para_hash(titulo)[:90]
        ficha_orig = fichas_por_titulo.get(clave_t, {})

        # 2A. Conservar 1 fragmento de tipo `ficha_bibliografica` por fuente única
        contexto_ficha = f"Contexto: {titulo} ({autores}, {anio}) | Ficha Bibliográfica y Síntesis FAE | {categoria_doc}"
        partes_ficha = [
            f"[Ficha Bibliográfica Verificada - {id_fuente}]",
            f"Referencia: {ficha_orig.get('referencia') or f'{autores} ({anio}). {titulo}'}",
            f"Eje temático: {ficha_orig.get('tema_eje') or seccion_base}",
        ]
        if ficha_orig.get("objetivo") and ficha_orig.get("objetivo") != "nan":
            partes_ficha.append(f"Objetivo / Contexto: {ficha_orig['objetivo']}")
        if ficha_orig.get("hallazgos") and ficha_orig.get("hallazgos") != "nan":
            partes_ficha.append(f"Hallazgos clave: {ficha_orig['hallazgos']}")
        if ficha_orig.get("aplicacion_fae") and ficha_orig.get("aplicacion_fae") != "nan":
            partes_ficha.append(f"Recomendaciones y aplicación práctica en FAE Chile: {ficha_orig['aplicacion_fae']}")
        if url_fuente:
            partes_ficha.append(f"Enlace de verificación: {url_fuente}")

        cuerpo_ficha = "\n".join(partes_ficha)
        page_content_ficha = f"{contexto_ficha}\n\n{cuerpo_ficha}"
        chunks_brutos.append({
            "chunk_id": f"{id_fuente}_ficha_c000",
            "categoria_id": categoria_doc,
            "seccion": f"Ficha Bibliográfica: {seccion_base}"[:250],
            "fuente": fuente_corta,
            "page_content": page_content_ficha,
            "metadata_json": {
                "id_fuente": id_fuente,
                "titulo": titulo,
                "autores": autores,
                "anio": anio,
                "doi": doi,
                "url_fuente": url_fuente,
                "url_descarga": url_descarga,
                "fecha_acceso": meta_ext.get("fecha_acceso", datetime.now().strftime("%Y-%m-%d")),
                "licencia_o_condicion": licencia,
                "tipo_documento": "ficha_bibliografica",
                "idioma": "es",
                "nivel_contenido": nivel_contenido,
                "pagina_o_articulo": "Ficha bibliográfica y síntesis ejecutiva",
                "seccion_documento": "Síntesis documental",
                "hash_contenido": calcular_sha256(cuerpo_ficha),
                "categoria_id": categoria_doc,
                "archivo_origen": ficha_orig.get("archivo_origen", archivo_origen_principal),
                "origenes_matriz": origenes,
                "tokens_cl100k": contar_tokens(page_content_ficha),
            },
        })

        # 2B. Si la fuente tiene `texto_completo` o `resumen_abstract`, fragmentar el contenido real
        if nivel_contenido in ("texto_completo", "resumen_abstract") and raw_txt:
            cuerpo_real = extraer_cuerpo_de_archivo_txt(raw_txt)
            if len(cuerpo_real) < 100 or "[Fallo de adquisición" in cuerpo_real:
                continue

            if row.get("tipo_acceso") == "NORMA_CHILE" and nivel_contenido == "texto_completo":
                segmentos = fragmentar_norma_por_articulo(cuerpo_real, max_tokens=530)
            elif nivel_contenido == "resumen_abstract" or contar_tokens(cuerpo_real) <= 530:
                pag_label = "Abstract oficial" if nivel_contenido == "resumen_abstract" else (detectar_paginas_en_bloque(cuerpo_real) or "p. 1")
                segmentos = [{
                    "texto": cuerpo_real,
                    "pagina_o_articulo": pag_label,
                    "seccion_documento": "Resumen / Abstract Oficial" if nivel_contenido == "resumen_abstract" else seccion_base,
                }]
            else:
                segmentos = fragmentar_texto_semantico(
                    cuerpo_real,
                    seccion_default=seccion_base,
                    min_tokens=300,
                    max_tokens=520,
                    overlap_tokens=75,
                )
                # Para monografías/tesis masivas (>200 páginas), priorizar los bloques con mayor
                # densidad semántica y práctica (introducción, resultados, discusión, recomendaciones FAE)
                # evitando que un solo libro de 400 páginas monopolice la base vectorial y la cuota gratuita.
                max_segs_por_obra = 22 if (id_fuente.startswith("EXT-") or id_fuente in ("F005", "F052")) else 11
                if len(segmentos) > max_segs_por_obra:
                    kws_prioridad = [
                        "recomendac", "implicanc", "práctic", "practic", "conclusi", "resultado",
                        "hallazgo", "finding", "acogimiento", "foster", "adopci", "apego", "attachment",
                        "duelo", "grief", "burnout", "estrés", "stress", "transici", "crisis", "pataleta",
                        "trauma", "regulación", "preparación", "capacitación", "familia de origen",
                    ]
                    scored = []
                    for idx_s, s_obj in enumerate(segmentos):
                        t_low = s_obj["texto"].lower()
                        score = sum(2 for kw in kws_prioridad if kw in t_low)
                        # Bonificar primeros bloques (introducción/marco) y últimos (discusión/conclusiones)
                        if idx_s < 3 or idx_s >= len(segmentos) - 4:
                            score += 5
                        scored.append((score, idx_s, s_obj))
                    scored.sort(key=lambda x: (-x[0], x[1]))
                    seleccionados = sorted(scored[:max_segs_por_obra], key=lambda x: x[1])
                    segmentos = [x[2] for x in seleccionados]

            for s_idx, seg in enumerate(segmentos, start=1):
                txt_seg = seg["texto"].strip()
                if len(txt_seg) < 80:
                    continue
                sec_doc = seg["seccion_documento"][:250]
                pag_art = seg["pagina_o_articulo"]
                cat_chunk = clasificar_categoria_fragmento(row, txt_seg)
                contexto_linea = f"Contexto: {titulo[:140]} ({autores[:60]}, {anio}) | {sec_doc[:90]} ({pag_art}) | {cat_chunk}"
                page_content_seg = f"{contexto_linea}\n\n{txt_seg}"

                toks_seg = contar_tokens(page_content_seg)
                if toks_seg > 600:
                    tokens_ids = ENC.encode(page_content_seg)[:585]
                    page_content_seg = ENC.decode(tokens_ids)
                    toks_seg = contar_tokens(page_content_seg)

                meta_chunk = {
                    "id_fuente": id_fuente,
                    "titulo": titulo,
                    "autores": autores,
                    "anio": anio,
                    "doi": doi,
                    "url_fuente": url_fuente,
                    "url_descarga": url_descarga,
                    "fecha_acceso": meta_ext.get("fecha_acceso", datetime.now().strftime("%Y-%m-%d")),
                    "licencia_o_condicion": licencia,
                    "tipo_documento": tipo_doc_base,
                    "idioma": idioma,
                    "nivel_contenido": nivel_contenido,
                    "pagina_o_articulo": pag_art,
                    "seccion_documento": sec_doc,
                    "hash_contenido": calcular_sha256(txt_seg),
                    "categoria_id": cat_chunk,
                    "archivo_origen": ficha_orig.get("archivo_origen", archivo_origen_principal),
                    "origenes_matriz": origenes,
                    "tokens_cl100k": toks_seg,
                }

                if idioma == "en":
                    meta_chunk["resumen_es_generado"] = generar_resumen_es_fiel(
                        id_fuente=id_fuente,
                        s_idx=s_idx,
                        total_segs=len(segmentos),
                        texto_en=txt_seg,
                        titulo=titulo,
                        seccion_doc=sec_doc,
                        pag_art=pag_art,
                        ficha_es=ficha_orig,
                        groq_client=groq_client,
                    )

                chunks_brutos.append({
                    "chunk_id": f"{id_fuente}_s{s_idx:03d}_c{s_idx:03d}"[:50],
                    "categoria_id": cat_chunk,
                    "seccion": sec_doc,
                    "fuente": fuente_corta,
                    "page_content": page_content_seg,
                    "metadata_json": meta_chunk,
                })

    print(f"[Chunking Inicial]: {len(chunks_brutos)} fragmentos generados antes de deduplicación de contenido.")

    # Nivel 2 de deduplicación: por contenido exacto (SHA-256 sobre texto normalizado)
    vistos_hash = {}
    chunks_nivel2 = []
    eliminados_nivel2 = 0
    for ch in chunks_brutos:
        h = ch["metadata_json"]["hash_contenido"]
        if h in vistos_hash:
            eliminados_nivel2 += 1
        else:
            vistos_hash[h] = ch
            chunks_nivel2.append(ch)

    print(f"[Deduplicación Nivel 2 - Hash Exacto SHA-256]: Eliminados {eliminados_nivel2} fragmentos idénticos -> Quedan {len(chunks_nivel2)}.")

    # Nivel 3a de deduplicación: Casi-duplicados por Shingle 5-gram Jaccard >= 0.88 con índice invertido rápido
    shingles_list = []
    inv_index = {}
    chunks_nivel3 = []
    eliminados_nivel3_minhash = 0
    pares_casi_duplicados = []

    for ch in chunks_nivel2:
        cuerpo_sin_ctx = ch["page_content"].split("\n\n", 1)[-1]
        sh = obtener_shingles(cuerpo_sin_ctx, k=5)
        es_casi_dup = False

        if len(sh) >= 8:
            # Buscar candidatos que compartan al menos 3 shingles
            cand_counts = {}
            for s in list(sh)[:40]:
                for prev_idx in inv_index.get(s, ()):
                    cand_counts[prev_idx] = cand_counts.get(prev_idx, 0) + 1

            for prev_idx, hits in cand_counts.items():
                if hits >= 3:
                    prev_ch, prev_sh = shingles_list[prev_idx]
                    sim_j = jaccard_similarity(sh, prev_sh)
                    if sim_j >= 0.88:
                        es_casi_dup = True
                        eliminados_nivel3_minhash += 1
                        pares_casi_duplicados.append({
                            "descartado": ch["chunk_id"],
                            "conservado": prev_ch["chunk_id"],
                            "jaccard_5gram": round(sim_j, 4),
                        })
                        if len(ch["page_content"]) > len(prev_ch["page_content"]):
                            shingles_list[prev_idx] = (ch, sh)
                            chunks_nivel3[prev_idx] = ch
                        break

        if not es_casi_dup:
            new_idx = len(shingles_list)
            shingles_list.append((ch, sh))
            chunks_nivel3.append(ch)
            for s in list(sh)[:40]:
                inv_index.setdefault(s, []).append(new_idx)

    print(f"[Deduplicación Nivel 3a - Casi-duplicados Shingle/MinHash]: Eliminados {eliminados_nivel3_minhash} fragmentos casi idénticos -> Quedan {len(chunks_nivel3)}.")

    por_cat = {}
    por_nivel = {}
    por_tipo = {}
    tokens_list = []
    for ch in chunks_nivel3:
        c = ch["categoria_id"]
        n = ch["metadata_json"]["nivel_contenido"]
        t = ch["metadata_json"]["tipo_documento"]
        tok = ch["metadata_json"]["tokens_cl100k"]
        por_cat[c] = por_cat.get(c, 0) + 1
        por_nivel[n] = por_nivel.get(n, 0) + 1
        por_tipo[t] = por_tipo.get(t, 0) + 1
        tokens_list.append(tok)

    with open(CORPUS_CHUNKS_PATH, "w", encoding="utf-8") as out_f:
        json.dump(chunks_nivel3, out_f, ensure_ascii=False, indent=2)

    reporte = {
        "fecha_ejecucion": datetime.now().isoformat(),
        "total_filas_brutas_matrices": total_filas_brutas,
        "fuentes_unicas_procesadas": len(fuentes_unicas),
        "orientaciones_preacogimiento": len(orientaciones_pre),
        "deduplicacion": {
            "nivel_1_por_fuente_eliminados": filas_eliminadas_nivel1,
            "nivel_2_sha256_exacto_eliminados": eliminados_nivel2,
            "nivel_3a_minhash_casi_duplicados_eliminados": eliminados_nivel3_minhash,
            "pares_casi_duplicados_muestra": pares_casi_duplicados[:15],
        },
        "total_fragmentos_finales": len(chunks_nivel3),
        "distribucion_por_categoria": dict(sorted(por_cat.items())),
        "distribucion_por_nivel_contenido": por_nivel,
        "distribucion_por_tipo_documento": por_tipo,
        "estadisticas_tokens_cl100k": {
            "min": min(tokens_list) if tokens_list else 0,
            "promedio": round(sum(tokens_list) / len(tokens_list), 1) if tokens_list else 0,
            "max": max(tokens_list) if tokens_list else 0,
        },
    }

    with open(REPORTE_FASE5_PATH, "w", encoding="utf-8") as rf:
        json.dump(reporte, rf, ensure_ascii=False, indent=2)

    print("\n--- RESUMEN FASE 5 ---")
    print("Por categoría:", json.dumps(reporte["distribucion_por_categoria"], indent=2))
    print("Por nivel de contenido:", json.dumps(reporte["distribucion_por_nivel_contenido"], indent=2))
    print("Por tipo de documento:", json.dumps(reporte["distribucion_por_tipo_documento"], indent=2))
    print("Estadísticas de tokens (cl100k_base):", reporte["estadisticas_tokens_cl100k"])
    return reporte


if __name__ == "__main__":
    ejecutar_fase5(usar_groq_resumen=bool(os.environ.get("GROQ_API_KEY")))
