# URBE 3D — Contexto Completo y Guía de Pitch para Seba

**Evento:** Hack Infra Futuro 2026 (UDD, Las Condes)  
**Track:** `01 · Sociedad, Ciudades y Territorio` (Sponsor: **CChC**)  
**Enunciado oficial del track:**  
> *"La información con que se planifican las ciudades está dispersa y es ilegible. Construye software que la ordene y la haga entendible."*

---

## 1. Qué es URBE 3D (y cómo responde a los 6 puntos del track CChC)

**URBE 3D** es un **Copiloto Territorial 3D** aplicado a un caso real en **Plaza Perú / El Golf (Las Condes)** —el mismo barrio donde estamos en la hackatón— que conecta datos públicos reales dispersos en un gemelo visual interactivo.

Cómo cubrimos los 6 ejes del track de la CChC:
1. **Normativa urbana (*qué se puede construir, dónde y quién lo decide*):** Simulador en 3D con las reglas del Plan Regulador Comunal (PRC) de Las Condes (zonas `EAa+cm`, `EAa+ca`, `EAm`, `AV-Parque`, altura máxima, constructibilidad, ocupación de suelo, rasante 70°, incentivo de +1 piso por placa comercial y excepción de antejardín gastronómico en Isidora Goyenechea).
2. **Datos desconectados (*municipios, ministerios y privados que no se hablan*):** Cruzamos en tiempo real **Croma API** (**Mapas SII** por rol comuna-manzana-predio, **Ley Chile / BCN** y dictámenes de **Contraloría General de la República**) junto con normativa municipal e inteligencia artificial (**Mistral AI**).
3. **Impacto en el barrio (*tráfico, servicios, áreas verdes y riesgos*):** Al simular un proyecto nuevo, calculamos estimación de usuarios diarios, viajes diarios (y si gatilla **IMIV**), riesgo de sombra sobre **Plaza Perú** y mitigaciones exigibles.
4. **Uso real de la ciudad:** Partimos desde geometría y alturas reales extraídas de OpenStreetMap / Blender (`ciudad.glb`), midiendo en vivo cada edificio existente en metros, pisos estimados y huella en m².
5. **Participación ciudadana (*capturar mucho más que un simple sí o no*):** Pestaña **Vecinos** donde residentes, trabajadores y comerciantes seleccionan prioridades concretas por manzana (`Áreas verdes`, `Comercio local`, `Menor altura/sombra`, `Vivienda asequible`, `Movilidad peatonal`, `Seguridad`) y el mapa 3D se colorea como mapa de calor vecinal.
6. **Entender y decidir (*software útil para alguien real en su ciudad*):** Cualquier vecino, arquitecto, desarrollador o funcionario municipal entiende en segundos qué pasa en su manzana sin leer 200 páginas de PDFs legales.

---

## 2. Qué ya está construido y funcionando en vivo

- **Tu modelo 3D (`ciudad.glb`) integrado y mejorado en tiempo real:**
  - Separamos automáticamente en código las manzanas fusionadas: hoy hay **88 edificios individuales seleccionables** (incluyendo nombres reales como `Banco de Chile`, `Centro Médico Dávila Las Condes`, `Edificio Olimpo`, `PF Chang's`, `Starbucks`, y los 9 edificios de `Don Carlos Sur`, etc.), con aristas tipo maqueta arquitectónica CAD.
  - Botón en barra superior para cambiar entre **Edificio** (clic individual) y **Manzana** (bloque normativo completo).
  - Al hacer clic en cualquier edificio se muestra su **altura real en metros, pisos estimados y huella en m²** comparada al tiro contra el tope del PRC de Las Condes.
- **4 Capas visuales en el 3D:** `Normativa PRC`, `Uso de Suelo`, `Avalúo SII` y `Participación`.
- **Conexión en vivo con Croma API (`api.croma.run`):**
  - **Mapas SII:** Consulta avalúo fiscal real, destino, área homogénea y dirección por Rol (con roles reales de El Golf cargados, como `Isidora Goyenechea 3000` rol `299-326`, `Apoquindo 3150` rol `209-629`, `Apoquindo 3300` rol `211-1`, `Carmencita 13` rol `205-1`).
  - **Ley Chile + Contraloría:** Búsqueda en vivo de leyes y dictámenes oficiales sobre permisos de edificación, antejardines y urbanismo.
- **Simulador PRC en 3D:** Sliders de pisos, ocupación y uso de suelo que dibujan el volumen propuesto en **verde (cumple)**, **ámbar (al límite)** o **rojo (incumple)** directo sobre la huella del edificio real, junto a un plano translúcido con el tope máximo permitido.
- **Copiloto IA con Mistral AI (`mistral-small-latest`) + Voz:** Responde preguntas en lenguaje natural citando fuentes reales de Croma, **ilumina automáticamente las manzanas/edificios relevantes en el 3D** y tiene botón **Escuchar** para narración por voz.

---

## 3. Estructura sugerida del Pitch (3 minutos total)

> **Regla:** El jurado de la CChC conoce de memoria el dolor de aprobar proyectos, la DOM, el PRC, el SII y los conflictos vecinales. Habla directo a ese dolor, con demo en vivo sin diapositivas eternas.

### Láminas (máximo 5–6 slides limpias)
1. **Slide 1 — Portada (10s):**  
   - Nombre: **URBE 3D** — *Copiloto Territorial para entender y decidir la ciudad*.  
   - Visual: Render oscuro de Blender de Plaza Perú / El Golf con acento violeta (`#7c3aed`) y verde esmeralda (`#10b981`).
2. **Slide 2 — El Problema (25s):**  
   - *"Planificar o evaluar un proyecto en Chile obliga a cruzar 4 mundos que no se hablan: SII (avalúo/rol), BCN/Ley Chile, dictámenes de Contraloría y PDFs del Plan Regulador Comunal."*  
   - *"Y cuando se consulta al barrio, el vecino solo recibe una pregunta binaria de 'sí o no' sin entender alturas, sombras ni mitigaciones."*
3. **Slide 3 — La Solución (20s):**  
   - **URBE 3D:** Ordenamos los datos públicos dispersos sobre un modelo 3D real del barrio para que **arquitectos, municipios y vecinos** hablen el mismo idioma visual.
4. **Slide 4 — Demo en Vivo (90s) *(ver guion exacto abajo)*:**  
   - Mostrar la app corriendo en `localhost:5173`.
5. **Slide 5 — Arquitectura / Infraestructura (20s):**  
   - Geometría real OSM/Blender (`.glb` con 88 edificios medidos en tiempo real) + **Croma API** (SII Mapas + Ley Chile + Contraloría) + **Mistral AI** (síntesis y control visual del 3D) + Simulador PRC Las Condes + Participación ciudadana persistente.
6. **Slide 6 — Cierre / Proyección (15s):**  
   - *"Hoy probamos El Golf / Plaza Perú. Mañana cualquier municipio o inmobiliaria puede cargar su cuadrante y su Plan Regulador para evaluar proyectos, transparentar impacto y construir ciudad con menos fricción."*

---

## 4. Guion exacto de la Demo en Vivo (90 segundos)

1. **[0:00–0:20] Exploración + Datos reales del SII (Croma):**
   - Muestra el modelo 3D de Plaza Perú / El Golf con las 4 capas (`Normativa PRC` → `Avalúo SII`).
   - Haz clic en un edificio real (ej. `Manzana Isidora Norte` / `Isidora 3000`): *"Al hacer clic vemos su altura real medida en 3D y consultamos en vivo al SII vía Croma: dirección oficial, destino y avalúo fiscal real."* (Clic en **Consultar Rol SII en Croma**).
2. **[0:20–0:45] Simulador Normativo 3D (El momento "WOW"):**
   - Cambia a pestaña **Simular**. Clic en **"Cargar medidas..."** y sube el slider de pisos por encima del máximo permitido (ej. 22 pisos en zona de 18–19P, o simula en `Plaza Perú`).
   - El edificio en el 3D se vuelve **rojo** y muestra el checklist exacto de rechazo PRC + impacto en viajes diarios (gatilla IMIV) y riesgo de sombra sobre Plaza Perú. Baja los pisos hasta que vuelva a **verde**.
3. **[0:45–1:10] Copiloto IA (Mistral + Croma Ley Chile/Contraloría):**
   - Cambia a pestaña **Copiloto** y haz clic en el prompt rápido de *Isidora Goyenechea / excepción gastronómica*.
   - Muestra cómo **Mistral** responde en segundos citando **fuentes reales de Ley Chile y Contraloría**, ilumina automáticamente las manzanas sobre Isidora Goyenechea en el 3D y presiona **Escuchar** para demostrar la voz.
4. **[1:10–1:30] Participación Ciudadana:**
   - Cambia a pestaña **Vecinos**, selecciona una prioridad (ej. `Menor altura/sombra` o `Movilidad peatonal`), registra un aporte breve y activa la capa **Participación** arriba para mostrar cómo el mapa 3D refleja dónde se concentran las demandas del barrio.

---

## 5. Qué puedes hacer tú ahora (priorizado para ganar)

1. **[Prioridad 1] Armar el mazo de 5–6 slides y ensayar el relato de 3 min:**
   - Usa la estructura de la Sección 3.
   - Mantén el diseño minimalista oscuro (fondo `#09090b`, blanco/gris claro y acentos violeta `#7c3aed` + esmeralda `#10b981` para que haga match exacto con la app).
2. **[Prioridad 2] Sacar 2–3 renders rápidos en Blender para las slides:**
   - Una vista isométrica nocturna/oscura de **Plaza Perú / El Golf** con luz violeta suave para la portada (Slide 1).
   - Un detalle en perspectiva hacia las torres de Isidora Goyenechea / Apoquindo para la Slide 2 o 6.
   - *(Tip: con Workbench/Eevee rápido en Blender toma 2 minutos por imagen y eleva muchísimo la estética del pitch).*
3. **[Opcional, solo si sobra tiempo] Renombrar en Blender los edificios `element.007`–`element.056`:**
   - Si quieres, puedes ponerle nombre real a alguno que ubiques fácil (ej. algún edificio conocido de Don Carlos o Carmencita) y volver a exportar `assets/ciudad.glb`. No es obligatorio porque nuestro código ya separa y mide los 88 edificios automáticamente.
4. **[Últimas 2 horas] Grabar video de respaldo:**
   - Cuando congelemos features, grabamos juntos en OBS/pantalla el flujo de 90 segundos funcionando por si el Wi-Fi del escenario falla al momento de pasar adelante.

---

## 6. Comandos rápidos de Git (en tu rama `seba`)

*(También se los puedes pedir directo a tu Gemini CLI dentro de `~/Repositorios/Hack-Infra-Futuro`)*:

- **Traer lo último que hizo Juan en `main` (para correr y probar la app en tu PC):**
  ```bash
  git pull origin main
  ```
- **Subir cambios tuyos (si actualizas `assets/ciudad.glb` o subes renders en `assets/`):**
  ```bash
  git add assets/
  git commit -m "update: assets 3d / renders"
  git push
  ```
- **Levantar la app en local (después de tener el `.env` con las API keys):**
  ```bash
  npm run install:all
  npm run dev
  ```
  Luego abrir `http://localhost:5173`.
