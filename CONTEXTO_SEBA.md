# Trazo — Contexto Completo y Guía de PPT / Pitch para Seba

**Evento:** Hack Infra Futuro 2026 (UDD, Las Condes)  
**Track:** `01 · Sociedad, Ciudades y Territorio` (Sponsor: **CChC**)  
**Formato Fase 1 (mesa con juez y escenario):** **3 minutos exactos**  
1. Pitch con presentación de apoyo (link público, ej. Google Slides).  
2. Flujo principal funcionando en vivo de principio a fin.  
3. Justificación rápida de por qué el proyecto es técnicamente complejo y no trivial.

---

## 1. Rúbrica de Evaluación (¡Armar las slides pensando en esto!)

| Criterio | Peso | Qué evalúa el jurado | Cómo lo cubrimos |
|---|---:|---|---|
| **Impacto** | **35%** | ¿Cuánto mejora la vida de las personas si prospera? | Enfoque principal en **inmobiliarias, constructoras, arquitectos y municipios**: destrabar semanas de análisis territorial/permisología, evitar rechazos DOM y proyectos judicializados, y así **acelerar vivienda e infraestructura con mejor calidad urbana** (sin sombras abusivas, con comercio activo y mitigaciones viales reales). |
| **Creatividad** | **25%** | ¿Es novedosa y significativamente mejor o una copia? | Unifica en **una sola maqueta 3D** 4 herramientas que hoy están rotas y dispersas: (1) catastro SII + mercado UF/m² + riesgo DOM/SEIA, (2) simulador y optimizador automático de cabida PRC, (3) copiloto legal conectado a Ley Chile y Contraloría que **ilumina manzanas en el 3D**, y (4) prioridades vecinales por manzana + Pre-CIP. |
| **Funcionalidad** | **25%** | ¿Funciona de principio a fin o es solo promesa? | Demo **100% en vivo** de punta a punta: clic predio → SII + UF/m² → modo Terreno → Simular rechazo (rojo) → Optimizar y aplicar (verde) + sombra solar → Copiloto legal iluminando 3D → Exportar Pre-CIP → cambio a Ñuñoa (multi-comuna / multi-escala). |
| **Complejidad técnica** | **15%** | ¿Es superficial o un sistema real? | 25–30 seg al final: algoritmo propio de separación geométrica `.glb` en navegador, motor PRC determinístico verificado por el optimizador, y orquestación paralela de Croma (SII/Ley Chile/CGR) + Firecrawl + LLM con caché y arquitectura multi-comuna. |

---

## 2. Qué ya está construido y funcionando en vivo

- **Navegación 3D Multi-Comuna y Multi-Escala (modelos Blender/OSM reales):**
  - **Las Condes · El Golf (`ciudad.glb`):** 88 edificios individuales nombrados con datos reales OSM (ej. `Tiramisú · Isidora Goyenechea 3141`, `Embajada del Reino Unido · El Bosque Norte 125`, etc.) + zonas PRC (`EAa+cm`, `EAa+ca`, `EAm`, `AV-Parque`).
  - **Ñuñoa · Plaza Ñuñoa (`nunoa.glb` + vista comunal `nunoa_comuna.glb`):** 109 edificios reales (`La Batuta`, `Teatro UC`, etc.) + 5 zonas PRC incluyendo la **Modificación 18** en Av. Irarrázaval (`Z-1` a `Z-4` y `AV-Parque`).
- **3 Modos de selección:**
  - **`Edificio`:** clic en cualquier edificio para ver cota real en metros, pisos estimados, huella en m² y diagnóstico (`Potencial +XP`, `Consolidado` o `Preexistente sobre PRC · Art. 62 LGUC`).
  - **`Manzana`:** selecciona la manzana normativa completa.
  - **`Terreno`:** modo interactivo para marcar un terreno libre (~1.200 m²) y simular qué proyecto cabe ahí.
- **4 Capas visuales en el 3D:** `Normativa PRC`, `Uso de Suelo`, `Avalúo SII` y `Participación`.
- **Análisis Catastral y de Mercado en `Explorar`:**
  - **Catastro SII en vivo (Croma):** avalúo fiscal, destino y área homogénea por Rol real.
  - **Mercado y Riesgo (Firecrawl + IA):** botones `Benchmark UF/m²` y `Riesgo PRC / DOM` por edificio o sector.
  - **Jurisprudencia y Normas:** consulta automática a **Ley Chile** y **Contraloría**.
  - **Exportar Pre-CIP:** genera informe técnico imprimible / PDF con normativa, geometría 3D, datos SII y prioridades vecinales.
- **Simulador 3D + Optimización IA + Recorrido Solar:**
  - Sliders de altura (pisos), ocupación, superficie y placa comercial (`+1 piso incentivo`) con volumen 3D en **verde (cumple)**, **ámbar (al límite)** o **rojo (incumple)**.
  - Botón **`Optimizar`** → calcula cabida 100% conforme al PRC → **`Aplicar al modelo 3D`**.
  - **Simulador solar real de Santiago (08:00–19:00)** con Play/Pause.
  - Cálculo de **usuarios/día, viajes/día, riesgo de sombra y gatillante IMIV**.
- **Copiloto IA y Capa `Vecinos`:**
  - Preguntas en lenguaje natural que responden con fuentes oficiales e **iluminan las manzanas clave en el 3D**.
  - Registro de prioridades ciudadanas por manzana como insumo temprano de riesgo social y mitigaciones.

---

## 3. Estética visual para las slides

La app usa una **estética arquitectónica cálida de día** (maqueta limpia, sin modo oscuro):
- **Fondo principal:** Alabastro cálido `#F6F5F1` / `#F2F0EA` y tarjetas blancas `#FFFFFF`.
- **Texto principal:** Piedra oscuro `#1C1917` (`stone-900`) y grises neutros `#57534E` (`stone-600`).
- **Acento principal:** Terracota arquitectónico `#C2593F`.
- **Acento cumplimiento / terreno disponible:** Verde esmeralda `#10B981`.
- **Acento alerta / rechazo PRC:** Ámbar `#F59E0B` y rojo `#EF4444`.

> Usa capturas reales de la app (pantalla clara) y evita vocabulario en inglés innecesario (usar **"análisis catastral y de mercado"**, **"prefactibilidad territorial"** en lugar de *due diligence*).

---

## 4. Estructura sugerida de la PPT (5 láminas limpias en Google Slides)

1. **Slide 1 — Portada:**
   - **Trazo** · *Copiloto Territorial 3D para Prefactibilidad Urbana e Inmobiliaria*.
   - Track 01: Sociedad, Ciudades y Territorio (CChC).
   - Visual: Captura limpia de la app sobre fondo `#F6F5F1`.
2. **Slide 2 — El Problema (20s):**
   - Evaluar un terreno antes de comprar o diseñar toma **semanas**: cruzar PRC en PDF, roles del SII, dictámenes de Contraloría, precios UF/m², impacto vial (IMIV) y fricción con el barrio.
   - Un error significa **meses de rechazo en la DOM o proyectos judicializados**, frenando inversión y encareciendo la vivienda y la ciudad.
3. **Slide 3 — La Solución (Creatividad · 25%):**
   - **Trazo** unifica en una sola vista 3D:
     1. Análisis catastral en vivo (SII) + Benchmark UF/m² y riesgo DOM/SEIA.
     2. Simulador y optimizador automático de cabida PRC + sombra solar real.
     3. Copiloto legal conectado a Ley Chile y Contraloría que ilumina el 3D.
     4. Exportación de Pre-CIP + prioridades vecinales por manzana.
4. **Slide 4 — Complejidad Técnica (15%):**
   - Diagrama simple de arquitectura:
     `Modelos 3D OSM/Blender (.glb) → Separación geométrica en navegador → Motor Normativo PRC determinístico + Croma (SII / Ley Chile / CGR) + Firecrawl + IA → Simulación 3D y Pre-CIP`
   - 3 balas clave: (a) procesamiento de mallas 3D y alturas reales en metros en el navegador, (b) motor PRC determinístico que valida al optimizador (sin alucinaciones), (c) orquestación paralela multi-comuna.
5. **Slide 5 — Impacto y Escalabilidad (35%):**
   - **Para inmobiliarias, arquitectos y municipios:** de semanas a minutos en prefactibilidad y menos rechazos DOM.
   - **Para la ciudad y las personas:** menos sobrecostos por permisología, proyectos destrabados más rápido y mejor calidad urbana (sol, áreas verdes, placa comercial y mitigaciones tempranas).
   - Ya operativo en **2 comunas reales (Las Condes y Ñuñoa)**, escalable a cualquier comuna de Chile.

---

## 5. División de Roles y Tiempos (3 minutos exactos)

- **Seba (0:00–0:45 Pitch + Slides | 2:45–3:00 Cierre de impacto):**
  - Abre con el problema de prefactibilidad/permisología, presenta Trazo como multiherramienta 3D y cierra conectando el impacto con la ciudad y escalabilidad.
- **Juan (0:45–2:20 Demo en vivo | 2:20–2:45 Complejidad técnica):**
  - **0:45–1:10:** Clic edificio en El Golf → altura/potencial → Catastro SII → Benchmark UF/m² / Riesgo DOM.
  - **1:10–1:45:** Modo `Terreno` → Simular rechazo (rojo) → `Optimizar` → `Aplicar al modelo 3D` (verde) → slider solar + IMIV.
  - **1:45–2:10:** Copiloto legal (ilumina manzanas 3D) → `Exportar Pre-CIP` → cambio a **Ñuñoa**.
  - **2:10–2:20:** Vistazo rápido a `Vecinos` (mitigación temprana de fricciones).
  - **2:20–2:45:** 3 puntos de complejidad técnica.

> **Tip clave para la demo:** 10 minutos antes de que pase el juez, precalentar el caché haciendo una vez los clics exactos de la demo para que todo responda instantáneo.

---

## 6. Comandos rápidos para levantar la app

```bash
git pull origin main
npm run install:all
npm run dev
```
Abrir `http://localhost:5173`. *(Recordar mantener el `.env` local con las API keys; nunca se sube a Git).*
