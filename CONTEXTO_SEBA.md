# URBE 3D — Contexto Completo y Guía de Pitch para Seba

**Evento:** Hack Infra Futuro 2026 (UDD, Las Condes)  
**Track:** `01 · Sociedad, Ciudades y Territorio` (Sponsor: **CChC**)  
**Enunciado oficial del track:**  
> *"La información con que se planifican las ciudades está dispersa y es ilegible. Construye software que la ordene y la haga entendible."*

---

## 1. Propósito claro de URBE 3D (el "Puente CChC")

**URBE 3D** es un **Simulador de Potencial Urbano e Impacto en el Barrio** que actúa como **puente visual entre inmobiliarias/arquitectos, municipios y vecinos**.

- **El dolor real que resuelve:**
  1. Para **evaluar un terreno o un paño subutilizado** en Chile, un arquitecto o desarrollador debe cruzar 4 fuentes desconectadas: SII (rol/avalúo), Ley Chile / Contraloría, ordenanzas municipales PDF (PRC / DOM) y la realidad física del barrio.
  2. Cuando un proyecto se presenta a **municipios y vecinos**, nadie entiende alturas reales, sombras ni carga vial hasta que el conflicto ya está judicializado ("permisología" y rechazo binario de *sí / no*).
- **Cómo responde URBE 3D:**
  - Ordena toda esa data dispersa sobre un **gemelo 3D real** del barrio.
  - Muestra al instante si un predio tiene **potencial constructivo disponible** (`Potencial +XP`), si ya está **consolidado** o si es **preexistente sobre PRC vigente** (Art. 62 LGUC, útil como contexto urbano).
  - Permite **marcar un terreno libre (`Terreno`) o elegir cualquier predio**, simular un edificio nuevo en 3D, optimizarlo con **Mistral AI** para cumplir el PRC, medir **sombras reales en Santiago (08:00–19:00)**, **impacto vial (IMIV)** y recoger **prioridades vecinales con contexto**.

---

## 2. Qué ya está construido y funcionando en vivo

- **Plataforma Multi-Comuna en 3D (modelos Blender/OSM reales):**
  - **Las Condes · El Golf (`ciudad.glb`):** 88 edificios individuales nombrados con datos reales OSM (ej. `Tiramisú · Isidora Goyenechea 3141`, `Embajada del Reino Unido · El Bosque Norte 125`, `Edificio Olimpo`, `Banco de Chile`, etc.) + 9 zonas PRC (`EAa+cm`, `EAa+ca`, `EAm`, `AV-Parque`).
  - **Ñuñoa · Plaza Ñuñoa (`nunoa.glb`):** 109 edificios reales (`La Batuta`, `Teatro UC`, `Edificio Acuario`, etc.) + 5 zonas PRC incluyendo la **Modificación 18** en Av. Irarrázaval (`Z-1` a `Z-4` y `AV-Parque`).
- **3 Modos de selección arriba a la derecha:**
  - **`Edificio`:** clic en cualquier edificio para ver su cota real en metros, pisos estimados, huella en m² y diagnóstico urbano (`Potencial +XP`, `Consolidado`, o `Preexistente sobre PRC`).
  - **`Manzana`:** selecciona la manzana normativa completa.
  - **`Terreno`:** modo interactivo para **hacer clic en cualquier espacio libre del mapa** y plantar un terreno vacío (~1.200 m²) y simular qué proyecto cabe ahí en medio del barrio existente.
- **4 Capas visuales en el 3D:** `Normativa PRC`, `Uso de Suelo`, `Avalúo SII` y `Participación`.
- **Simulador 3D + Optimización Mistral AI + Recorrido Solar:**
  - Sliders de altura (pisos), ocupación, superficie y placa comercial (`+1 piso incentivo`) que renderizan el edificio propuesto en **verde (cumple)**, **ámbar (al límite)** o **rojo (incumple)** sobre el predio o terreno marcado.
  - Botón **`Optimizar`** (**Mistral AI**) que calcula una cabida viable dentro del PRC y botón **`Aplicar al modelo 3D`** para ajustar el volumen en un clic.
  - **Simulador solar real de Santiago (08:00–19:00)** con botón Play/Pause para ver las sombras proyectadas sobre plazas y vecinos.
  - Cálculo automático de **usuarios/día, viajes/día, riesgo de sombra y gatillante IMIV**.
- **Datos públicos reales en vivo + Reporte:**
  - **Croma API (`api.croma.run`):** **Mapas SII** (avalúo fiscal, destino, área homogénea por Rol real) + **Ley Chile** + dictámenes de **Contraloría**.
  - **Firecrawl:** búsqueda en vivo de **Ordenanzas Municipales (PRC)** y **Permisos DOM** por comuna.
  - **Exportar Pre-CIP:** genera un informe técnico imprimible / PDF con normativa, geometría 3D, datos SII y aportes vecinales.
- **Copiloto IA (Mistral + Croma + Firecrawl + Voz)** y **Participación Ciudadana (`Vecinos`)** con prioridades concretas por sector.

---

## 3. Estética visual para las slides (¡IMPORTANTE: cambió a estética de día!)

La app tiene ahora una **estética arquitectónica cálida de día** (maqueta limpia, cero modo oscuro):
- **Fondo principal:** Alabastro cálido `#F6F5F1` / `#F2F0EA` y tarjetas blancas `#FFFFFF`.
- **Texto principal:** Piedra oscuro `#1C1917` (`stone-900`) y grises neutros `#57534E` (`stone-600`).
- **Acento principal:** Terracota arquitectónico `#C2593F`.
- **Acento cumplimiento / terreno disponible:** Verde esmeralda `#10B981` (`emerald-600`).
- **Acento alerta / preexistente:** Ámbar `#F59E0B` (`amber-500`) y rojo `#EF4444` para rechazo PRC.

> Si sacas pantallazos o renders de Blender para las slides, usa **fondo claro / maqueta diurna blanca con sombras suaves**, para que haga match exacto con el visor de la app.

---

## 4. Estructura sugerida del Pitch (3 minutos total)

### Láminas (máximo 5–6 slides limpias)
1. **Slide 1 — Portada (10s):**  
   - **URBE 3D** — *Simulador de potencial urbano e impacto en el barrio*.  
   - Visual: Captura limpia o render diurno de Plaza Perú / Plaza Ñuñoa sobre fondo `#F6F5F1` con detalle terracota `#C2593F`.
2. **Slide 2 — El Problema (25s):**  
   - *"Evaluar un predio o proyecto obliga a cruzar fuentes desconectadas: SII, Ley Chile, Contraloría y PDFs ilegibles del Plan Regulador."*  
   - *"Y cuando llega al barrio, la participación se reduce a un 'sí o no' sin entender alturas, sombras ni mitigaciones."*
3. **Slide 3 — La Solución: El Puente CChC (20s):**  
   - **URBE 3D** unifica normativa, datos reales y contexto 3D en un mismo idioma visual para **inmobiliarias/arquitectos, municipios y vecinos**.
4. **Slide 4 — Demo en Vivo (90s) *(ver guion abajo)*.**
5. **Slide 5 — Tecnología y Datos Reales (20s):**  
   - Modelos 3D reales (`El Golf` + `Plaza Ñuñoa`) + **Croma API** (SII, Ley Chile, Contraloría) + **Firecrawl** (Ordenanzas DOM/PRC) + **Mistral AI** (optimizador de cabida y Copiloto).
6. **Slide 6 — Cierre / Escalamiento (15s):**  
   - *"Hoy demostramos El Golf y Plaza Ñuñoa en vivo. Mañana cualquier municipio o desarrolladora carga su cuadrante y PRC para proyectar con menos fricción y más transparencia."*

---

## 5. Guion exacto de la Demo en Vivo (90 segundos)

1. **[0:00–0:20] Multi-comuna + Lectura de contexto (Ñuñoa & El Golf):**
   - Parte mostrando `Las Condes · El Golf` y cambia arriba a **`Ñuñoa · Plaza Ñuñoa`** para demostrar escala multi-comuna.
   - Haz clic en una casa baja (`Potencial +XP`, predio subutilizado) y luego en un edificio alto (`Preexistente sobre PRC · Art. 62 LGUC`, contexto urbano).
2. **[0:20–0:50] Modo `Terreno` + Simulador + Optimización IA + Sol (El momento "WOW"):**
   - Selecciona modo **`Terreno`** arriba a la derecha y haz clic en un espacio libre del mapa → clic en **`Simular edificio en este terreno →`**.
   - Sube los pisos hasta que salga en **rojo (Incumple PRC)** → haz clic en **`Optimizar`** (**Mistral AI**) → **`Aplicar al modelo 3D`**.
   - Mueve el **slider de hora solar** (arriba a la derecha) para mostrar en vivo las sombras reales del nuevo edificio sobre el barrio.
3. **[0:50–1:15] Datos oficiales reales + Pre-CIP:**
   - En **Explorar**, abre **Consultar Rol SII** (Croma), muestra **Ley Chile / Contraloría**, haz clic en **`Ordenanza PRC`** (**Firecrawl**) y menciona **`Exportar Pre-CIP`**.
4. **[1:15–1:30] Participación + Copiloto:**
   - Abre **Vecinos** (prioridades concretas + mapa de calor en la capa **Participación**) o haz una pregunta rápida al **Copiloto** que ilumine las manzanas en el 3D.

---

## 6. Qué puedes hacer tú ahora (priorizado)

1. **[Prioridad 1] Armar el mazo de 5–6 slides claras** (estética alabastro `#F6F5F1` + blanco + acento terracota `#C2593F`) y ensayar el relato de 3 minutos.
2. **[Prioridad 2] Hacer una corrida completa en tu PC** siguiendo el guion de 90s y revisar qué edificio/terreno se ve mejor en cámara para la demo.
3. **[Prioridad 3] Grabar un video respaldo de 60–90s** en OBS/pantalla con la demo completa funcionando por si falla el Wi-Fi del escenario mañana.

---

## 7. Comandos rápidos de Git (en tu rama `seba`)

- **Traer lo último de Juan desde `main`:**
  ```bash
  git pull origin main
  ```
- **Instalar dependencias (si falta algo tras el pull) y levantar la app:**
  ```bash
  npm run install:all
  npm run dev
  ```
  Luego abrir `http://localhost:5173`. *(Recuerda mantener tu `.env` local con las API keys; nunca se sube a Git).*
