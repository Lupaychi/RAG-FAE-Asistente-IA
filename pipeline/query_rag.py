# -*- coding: utf-8 -*-
"""
=================================================================================
Consulta Semántica y Generación RAG (Pinecone `text-embedding-3-small` + Groq)
Proyecto: Asistente RAG Familias de Acogida Especializada (FAE Chile / SPE)
=================================================================================
"""

import os
import sys
import json
import argparse
import openai
from pipeline_rag import (
    obtener_cliente_pinecone,
    obtener_cliente_groq,
    PINECONE_INDEX_NAME,
    PINECONE_NAMESPACE,
)


def buscar_semantica_pinecone(
    query: str,
    categoria: str | None = None,
    limite: int = 5,
    index_name: str = PINECONE_INDEX_NAME,
    namespace: str = PINECONE_NAMESPACE,
    pinecone_key: str | None = None,
) -> list[dict]:
    """
    Ejecuta búsqueda semántica en el índice documental de Pinecone (`text-embedding-3-small`,
    1536 dims, similitud coseno), aplicando opcionalmente filtro taxonómico por `categoria_id`.
    """
    pc = obtener_cliente_pinecone(api_key=pinecone_key)
    index = pc.index(name=index_name)

    campos_incluir = [
        "chunk_text",
        "categoria_id",
        "seccion",
        "fuente",
        "id_fuente",
        "titulo",
        "autores",
        "anio",
        "url_fuente",
        "nivel_contenido",
        "tipo_documento",
        "idioma",
        "pagina_o_articulo",
        "resumen_es_generado",
    ]

    kwargs_search = {
        "namespace": namespace,
        "top_k": limite,
        "score_by": [
            {
                "type": "embed",
                "fields": ["chunk_text"],
                "query": query,
            }
        ],
        "include_fields": campos_incluir,
    }
    if categoria:
        kwargs_search["filter"] = {"categoria_id": {"$eq": categoria}}

    resp = index.documents.search(**kwargs_search)

    resultados = []
    for match in resp.matches:
        m_dict = match.to_dict() if hasattr(match, "to_dict") else dict(match)
        doc_id = getattr(match, "_id", None) or m_dict.get("_id", "")
        score = float(getattr(match, "_score", 0.0) or m_dict.get("_score", 0.0))

        def _f(name: str, default: str = "") -> str:
            val = getattr(match, name, None)
            if val is None:
                val = m_dict.get(name, default)
            return str(val) if val is not None else default

        resultados.append({
            "chunk_id": doc_id,
            "categoria_id": _f("categoria_id"),
            "seccion": _f("seccion"),
            "fuente": _f("fuente"),
            "page_content": _f("chunk_text"),
            "similitud_coseno": score,
            "metadata_json": {
                "id_fuente": _f("id_fuente"),
                "titulo": _f("titulo"),
                "autores": _f("autores"),
                "anio": _f("anio"),
                "url_fuente": _f("url_fuente"),
                "nivel_contenido": _f("nivel_contenido"),
                "tipo_documento": _f("tipo_documento"),
                "idioma": _f("idioma", "es"),
                "pagina_o_articulo": _f("pagina_o_articulo"),
                "resumen_es_generado": _f("resumen_es_generado"),
            },
        })
    return resultados


def generar_respuesta_groq(query: str, resultados: list[dict]) -> str | None:
    """
    Si GROQ_API_KEY está configurada en el entorno, sintetiza una respuesta práctica
    y fundamentada en español usando Groq (`https://api.groq.com/openai/v1`) citando
    las fuentes recuperadas.
    """
    client = obtener_cliente_groq()
    if client is None or not resultados:
        return None

    bloques_ctx = []
    for idx, r in enumerate(resultados, start=1):
        m = r["metadata_json"]
        resumen_es = m.get("resumen_es_generado")
        extra_es = f"\n[Resumen en español del fragmento en inglés]: {resumen_es}" if resumen_es else ""
        bloques_ctx.append(
            f"[Fuente #{idx} | {r['chunk_id']} | Categoría: {r['categoria_id']} | Similitud: {r['similitud_coseno']:.4f}]\n"
            f"Título: {m.get('titulo') or r['fuente']}\n"
            f"Página/Artículo: {m.get('pagina_o_articulo', 's/p')} | URL: {m.get('url_fuente', 'N/A')}\n"
            f"Contenido:\n{r['page_content']}{extra_es}"
        )

    contexto_unido = "\n\n---\n\n".join(bloques_ctx)
    modelo_groq = os.environ.get("GROQ_MODEL", "openai/gpt-oss-120b")

    resp = client.chat.completions.create(
        model=modelo_groq,
        messages=[
            {
                "role": "system",
                "content": (
                    "Eres el Asistente Especializado para Familias de Acogida (FAE / Servicio Nacional de Protección Especializada a la Niñez y Adolescencia, Chile). "
                    "Responde siempre en español de manera empática, cálida, práctica y estrictamente fundamentada en los fragmentos recuperados.\n\n"
                    "REGLAS DE CALIDAD Y PERTINENCIA:\n"
                    "1. FILTRADO DE RUIDO POR SOLAPAMIENTO: Los fragmentos pueden incluir al inicio o al final líneas residuales de una sección contigua (por ejemplo, listas de ropa/ajuar, números de página o encabezados editoriales). Ignora por completo cualquier dato del fragmento que no tenga relación directa con la pregunta del usuario.\n"
                    "2. DESAMBIGUACIÓN POR ETAPA Y CONTEXTO FAE: Si la consulta del cuidador no especifica la edad del niño/a (por ejemplo, '¿qué hago si está llorando?'), organiza tu respuesta cubriendo claramente los escenarios pertinentes según la evidencia recuperada:\n"
                    "   - a) Si es lactante o guagua (0 a 2 años): el llanto como comunicación de necesidades y construcción de apego seguro.\n"
                    "   - b) Si es niño/a pequeño/a (2 a 5+ años): desborde emocional o pataleta, co-regulación adulta, acompañamiento sin castigos ni 'tiempo fuera'.\n"
                    "   - c) Enfoque de Acogimiento Familiar (FAE): considera que el llanto o rabieta demuestra confianza en el adulto cuidador o puede expresar temor/pena ante la separación, por lo que requiere presencia calmada, contención física respetuosa y validación emocional.\n"
                    "3. ACCIONES CONCRETAS (QUÉ HACER Y QUÉ EVITAR): Incluye pasos accionables claros ('Qué hacer en el momento', 'Qué hacer después cuando vuelva la calma' y 'Qué evitar') y menciona líneas de apoyo oficiales si aparecen en los fragmentos (como Fonoinfancia 800 200 818).\n"
                    "4. CITACIÓN VERIFICABLE: Cita cada fuente utilizada indicando Título, Autor/Institución, Página o Artículo y URL exacta. Asegúrate de cerrar todas tus ideas de forma completa sin dejar frases inconclusas."
                ),
            },
            {
                "role": "user",
                "content": f"Pregunta del usuario: {query}\n\nFragmentos recuperados de Pinecone (text-embedding-3-small):\n\n{contexto_unido}",
            },
        ],
        temperature=0.2,
        max_tokens=2500,
    )
    return resp.choices[0].message.content.strip()


def main():
    parser = argparse.ArgumentParser(description="Consulta Semántica Filtrada y Respuesta RAG FAE (Pinecone text-embedding-3-small + Groq)")
    parser.add_argument("query", help="Texto de consulta (ej. '¿qué hacer ante una pataleta de un niño acogido?')")
    parser.add_argument("--categoria", default=None, help="Filtrar por categoría (CAT-01, CAT-02, CAT-03, CAT-04, CAT-05)")
    parser.add_argument("--limite", "--top-k", dest="limite", default=5, type=int, help="Número de fragmentos a recuperar (default: 5)")
    parser.add_argument("--index-name", default=PINECONE_INDEX_NAME, help="Nombre del índice en Pinecone (default: text-embedding-3-small)")
    parser.add_argument("--namespace", default=PINECONE_NAMESPACE, help="Namespace en Pinecone (default: fae-chile)")
    parser.add_argument("--pinecone-key", default=os.environ.get("PINECONE_API_KEY", ""))
    parser.add_argument("--no-groq", action="store_true", help="Omitir síntesis generativa con Groq")

    args = parser.parse_args()

    print(f"\n[CONSULTA]: '{args.query}'")
    if args.categoria:
        print(f"[FILTRO TAXONÓMICO]: {args.categoria}")

    resultados = buscar_semantica_pinecone(
        query=args.query,
        categoria=args.categoria,
        limite=args.limite,
        index_name=args.index_name,
        namespace=args.namespace,
        pinecone_key=args.pinecone_key,
    )

    print(f"\n[FRAGMENTOS RECUPERADOS DE PINECONE (`text-embedding-3-small`): {len(resultados)}]")
    for i, r in enumerate(resultados, start=1):
        m = r["metadata_json"]
        print("=" * 80)
        print(f"Top {i} | Similitud Coseno: {r['similitud_coseno']:.4f} | Chunk: {r['chunk_id']} | Categoría: {r['categoria_id']}")
        print(f"Cita de origen: {m.get('titulo') or r['fuente']}")
        print(f"Página / Artículo: {m.get('pagina_o_articulo', 'N/A')} | Nivel: {m.get('nivel_contenido', 'N/A')} | Idioma: {m.get('idioma', 'es')}")
        print(f"URL verificable: {m.get('url_fuente', 'N/A')}")
        print("-" * 80)
        print(r["page_content"])
        if m.get("resumen_es_generado"):
            print(f"\n[Resumen fiel en español (Groq/RAG)]: {m['resumen_es_generado']}")

    if not args.no_groq and os.environ.get("GROQ_API_KEY"):
        print("\n" + "=" * 80)
        print("[RESPUESTA GENERADA CON GROQ (basada en la evidencia recuperada)]:")
        print("=" * 80)
        respuesta = generar_respuesta_groq(args.query, resultados)
        if respuesta:
            print(respuesta)


if __name__ == "__main__":
    main()
