# -*- coding: utf-8 -*-
"""
=============================================================================
FASE 4: Incorporación de Fuentes Prácticas Complementarias (Lista Blanca) para CAT-04
Proyecto: Reconstrucción Corpus RAG - Familias de Acogida Especializada (FAE / SPE)
Nota: Este script solo se ejecuta tras la confirmación explícita del usuario sobre
la lista candidata de fuentes de lista blanca.
=============================================================================
"""

import os
import csv
import json
import requests
from datetime import datetime
from fase2_3_scraping_y_extraccion import (
    extraer_pdf_bytes,
    extraer_html_texto,
    limpiar_texto_estructurado,
    detectar_idioma_seguro,
)

WORKSPACE = os.path.dirname(os.path.abspath(__file__))
MANIFIESTO_PATH = os.path.join(WORKSPACE, "manifiesto_fuentes_FAE.csv")
TEXTOS_DIR = os.path.join(WORKSPACE, "textos_extraidos")
LOG_PATH = os.path.join(WORKSPACE, "log_adquisicion.csv")

HEADERS = {"User-Agent": "RAG-FAE-Chile-USS/1.0 (Academic Research; mailto:chris.viva123@gmail.com)"}

FUENTES_CANDIDATAS_CAT04 = [
    {
        "id_fuente": "EXT-01",
        "categoria_sugerida": "CAT-04",
        "seccion": "Crianza práctica: Manejo respetuoso de pataletas y desregulación",
        "autor": "Chile Crece Contigo - Ministerio de Desarrollo Social y Familia",
        "anio": "2021",
        "titulo": "Cartilla de Crianza Respetuosa: Manejo respetuoso de las pataletas (10 recomendaciones prácticas de co-regulación y acompañamiento sin castigo)",
        "doi": "",
        "url_original": "https://www.crececontigo.gob.cl/wp-content/uploads/2022/04/10-Pataletas_2021.pdf",
        "dominio": "crececontigo.gob.cl",
        "tipo_acceso": "PDF_OFICIAL",
        "estrategia_sugerida": "Descarga directa PDF oficial Chile Crece Contigo -> PyMuPDF",
        "origen_matriz": "Refuerzo_Fase4_ListaBlanca_CAT04",
        "licencia": "Documento público oficial de libre acceso (Gobierno de Chile - Chile Crece Contigo)",
    },
    {
        "id_fuente": "EXT-02",
        "categoria_sugerida": "CAT-04",
        "seccion": "Crianza práctica: Regulación emocional y prevención de rabietas",
        "autor": "Chile Crece Contigo - Ministerio de Desarrollo Social y Familia",
        "anio": "2022",
        "titulo": "Guía práctica: Manejo respetuoso de las pataletas, comprensión del desarrollo emocional y co-regulación adulta",
        "doi": "",
        "url_original": "https://www.crececontigo.gob.cl/tema/manejo-respetuoso-de-las-pataletas/",
        "dominio": "crececontigo.gob.cl",
        "tipo_acceso": "PDF_OFICIAL",
        "estrategia_sugerida": "Extracción HTML guía oficial Chile Crece Contigo -> trafilatura",
        "origen_matriz": "Refuerzo_Fase4_ListaBlanca_CAT04",
        "licencia": "Material público oficial de libre acceso (Gobierno de Chile - Chile Crece Contigo)",
    },
    {
        "id_fuente": "EXT-03",
        "categoria_sugerida": "CAT-04",
        "seccion": "Crianza práctica: Comunicación sobre historia familiar, límites y adolescentes",
        "autor": "UNICEF Chile",
        "anio": "2020",
        "titulo": "¿Te suena familiar? Guía para la familia: comunicación efectiva, historia familiar, resolución de conflictos sin violencia y crianza en niñez y adolescencia",
        "doi": "",
        "url_original": "https://www.unicef.org/chile/media/4761/file/Te%20suena%20familiar.pdf",
        "dominio": "unicef.org",
        "tipo_acceso": "PDF_OFICIAL",
        "estrategia_sugerida": "Descarga directa PDF oficial UNICEF Chile -> PyMuPDF",
        "origen_matriz": "Refuerzo_Fase4_ListaBlanca_CAT04",
        "licencia": "Publicación institucional de acceso abierto (UNICEF Chile)",
    },
    {
        "id_fuente": "EXT-04",
        "categoria_sugerida": "CAT-04",
        "seccion": "Crianza práctica: Apego seguro, vínculo afectivo y co-regulación",
        "autor": "UNICEF Chile, Ministerio de Salud (MINSAL) y Chile Crece Contigo",
        "anio": "2018",
        "titulo": "Guía de Paternidad y Crianza Activa: construcción del apego seguro, consuelo del llanto, manejo del estrés parental y crianza sin violencia",
        "doi": "",
        "url_original": "https://www.unicef.org/chile/media/1106/file/guia_para_padres_paternidad_activa.pdf",
        "dominio": "unicef.org",
        "tipo_acceso": "PDF_OFICIAL",
        "estrategia_sugerida": "Descarga directa PDF oficial UNICEF/MINSAL -> PyMuPDF",
        "origen_matriz": "Refuerzo_Fase4_ListaBlanca_CAT04",
        "licencia": "Publicación interinstitucional de acceso abierto (UNICEF / MINSAL / Chile Crece Contigo)",
    },
    {
        "id_fuente": "EXT-05",
        "categoria_sugerida": "CAT-04",
        "seccion": "Crianza informada en trauma, apego y adolescentes en acogimiento",
        "autor": "Child Welfare Information Gateway (U.S. Department of Health and Human Services)",
        "anio": "2020",
        "titulo": "Parenting a Child Who Has Experienced Trauma: Practical Guide for Foster and Adoptive Parents (Trauma triggers, challenging behaviors, emotional regulation, and teens)",
        "doi": "",
        "url_original": "https://artifacts.childwelfare.gov/public/documents/parenting-child-whos-experienced-trauma.pdf",
        "dominio": "childwelfare.gov",
        "tipo_acceso": "PDF_OFICIAL",
        "estrategia_sugerida": "Descarga directa PDF oficial Child Welfare Information Gateway -> PyMuPDF",
        "origen_matriz": "Refuerzo_Fase4_ListaBlanca_CAT04",
        "licencia": "Dominio Público Federal (Children's Bureau / U.S. DHHS)",
    },
    {
        "id_fuente": "EXT-06",
        "categoria_sugerida": "CAT-04",
        "seccion": "Orientaciones prácticas FAE: Contacto con familia de origen, crisis y preparación para el egreso",
        "autor": "Servicio Nacional de Protección Especializada a la Niñez y Adolescencia (Mejor Niñez)",
        "anio": "2024",
        "titulo": "Orientaciones Técnicas para el funcionamiento de la modalidad de Familias de Acogida de la Línea de Acción Cuidado Alternativo de tipo Familiar (Resolución Exenta N.° 364)",
        "doi": "",
        "url_original": "https://servicioproteccion.gob.cl/601/articles-4963_archivo_01.pdf?ts=1786722117",
        "dominio": "servicioproteccion.gob.cl",
        "tipo_acceso": "PDF_OFICIAL",
        "estrategia_sugerida": "Descarga directa PDF oficial SPE Mejor Niñez -> PyMuPDF",
        "origen_matriz": "Refuerzo_Fase4_ListaBlanca_CAT04",
        "licencia": "Norma técnica pública oficial de libre acceso (SPE Chile)",
    },
    {
        "id_fuente": "EXT-07",
        "categoria_sugerida": "CAT-04",
        "seccion": "Preparación previa, postulación y acompañamiento cotidiano FAE",
        "autor": "Servicio Nacional de Protección Especializada a la Niñez y Adolescencia (Mejor Niñez)",
        "anio": "2025",
        "titulo": "Guía Oficial del Programa Familias de Acogida: requisitos, etapas de evaluación, acompañamiento técnico y preparación para la transición",
        "doi": "",
        "url_original": "https://www.servicioproteccion.gob.cl/portal/Familias-de-Acogida/",
        "dominio": "servicioproteccion.gob.cl",
        "tipo_acceso": "PDF_OFICIAL",
        "estrategia_sugerida": "Extracción HTML portal oficial SPE -> trafilatura",
        "origen_matriz": "Refuerzo_Fase4_ListaBlanca_CAT04",
        "licencia": "Información pública oficial del Estado de Chile (SPE)",
    },
]


def incorporar_fuentes_aprobadas(ids_aprobados: list[str] | None = None):
    os.makedirs(TEXTOS_DIR, exist_ok=True)
    with open(MANIFIESTO_PATH, "r", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        fieldnames = reader.fieldnames
        filas_actuales = [r for r in reader if not r["id_fuente"].startswith("EXT-")]

    nuevas_filas = []
    for cand in FUENTES_CANDIDATAS_CAT04:
        idf = cand["id_fuente"]
        if ids_aprobados is not None and idf not in ids_aprobados:
            continue
        url = cand["url_original"]
        print(f"[{idf}] Descargando {cand['titulo'][:65]}...")
        r = requests.get(url, headers=HEADERS, timeout=35)
        if r.status_code == 200:
            if r.content[:4] == b"%PDF" or url.lower().endswith(".pdf"):
                txt, pages, _ = extraer_pdf_bytes(r.content)
                metodo = "Fase4_Whitelist_PDF (PyMuPDF)"
            else:
                txt = extraer_html_texto(r.text, url)
                pages = 1
                metodo = "Fase4_Whitelist_HTML (trafilatura)"
            cuerpo = limpiar_texto_estructurado(txt)
            idioma = detectar_idioma_seguro(cuerpo)
            palabras = len(cuerpo.split())

            # Guardar archivos en textos_extraidos/
            with open(os.path.join(TEXTOS_DIR, f"{idf}.txt"), "w", encoding="utf-8") as tf:
                tf.write(
                    f"ID_FUENTE: {idf}\n"
                    f"TITULO: {cand['titulo']}\n"
                    f"AUTORES: {cand['autor']}\n"
                    f"ANIO: {cand['anio']}\n"
                    f"URL_FINAL: {url}\n"
                    f"NIVEL_CONTENIDO: texto_completo\n"
                    f"IDIOMA: {idioma}\n\n"
                    f"=== TEXTO EXTRAÍDO ===\n\n"
                    f"{cuerpo}\n"
                )
            with open(os.path.join(TEXTOS_DIR, f"{idf}.json"), "w", encoding="utf-8") as jf:
                json.dump({
                    "id_fuente": idf,
                    "titulo": cand["titulo"],
                    "autores": cand["autor"],
                    "anio": cand["anio"],
                    "doi": None,
                    "url_original": url,
                    "url_fuente": url,
                    "url_descarga": url,
                    "fecha_acceso": datetime.now().strftime("%Y-%m-%d"),
                    "licencia_o_condicion": cand["licencia"],
                    "nivel_contenido": "texto_completo",
                    "metodo_extraccion": metodo,
                    "idioma": idioma,
                    "num_paginas": pages,
                    "num_palabras": palabras,
                }, jf, ensure_ascii=False, indent=2)

            with open(LOG_PATH, "a", encoding="utf-8", newline="") as lf:
                csv.writer(lf).writerow([idf, metodo, url, 200, metodo, pages, palabras, "OK"])

            fila_csv = {k: "" for k in fieldnames}
            for k in cand:
                if k in fila_csv:
                    fila_csv[k] = cand[k]
            fila_csv["url_final"] = url
            fila_csv["nivel_contenido"] = "texto_completo"
            fila_csv["metodo_extraccion"] = metodo
            fila_csv["idioma"] = idioma
            fila_csv["num_paginas"] = pages
            fila_csv["num_palabras"] = palabras
            nuevas_filas.append(fila_csv)
            print(f"  -> OK ({pages} págs, {palabras} palabras)")

    todas = filas_actuales + nuevas_filas
    with open(MANIFIESTO_PATH, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(todas)
    print(f"Manifiesto actualizado con {len(nuevas_filas)} fuentes prácticas de lista blanca en CAT-04.")


if __name__ == "__main__":
    incorporar_fuentes_aprobadas()

