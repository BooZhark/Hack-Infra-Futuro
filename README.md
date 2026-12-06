# Trazo · Copiloto Territorial 3D

Plataforma interactiva de planificación urbana y simulación normativa para el Track 01: **Sociedad, Ciudades y Territorio (CChC)** — *Hack Infra Futuro 2026*.

**Trazo** ordena sobre un gemelo 3D real la información urbana dispersa (SII, Ley Chile, Contraloría, ordenanzas PRC/DOM y participación vecinal) para evaluar cabidas, impactos y consensos entre desarrolladores, municipios y vecinos.

---

## Capacidades principales

- **Navegación 3D multi-escala:**
  - **Región Metropolitana** (`rm_comunas.glb`): vista de cuenca con comunas habilitadas.
  - **Escala comunal** (`las_condes_comuna.glb`): red vial y acceso al cuadrante El Golf.
  - **Cuadrantes urbanos detallados:** **Las Condes · El Golf** (`ciudad.glb`, 87 volúmenes) y **Ñuñoa · Plaza Ñuñoa** (`nunoa.glb`, 109 volúmenes, incluyendo Modificación 18).
- **Modos de análisis:** `Edificio` (diagnóstico de potencial constructivo o preexistencia Art. 62 LGUC), `Manzana` (métricas agregadas y normativa PRC) y `Terreno` (simulación de obra nueva en cualquier predio libre del mapa).
- **Capas temáticas y recorrido solar:** `Normativa PRC`, `Uso de Suelo`, `Avalúo SII` y `Participación`, junto a simulación solar real de Santiago (08:00–19:00).
- **Simulador PRC y Optimizador IA:** verificación en vivo de altura, constructibilidad, ocupación de suelo, rasante e impacto vial (IMIV), con generación de escenarios de máxima cabida y consenso vecinal, más exportación de informe preliminar **Pre-CIP**.
- **Copiloto Territorial 3D y Participación:** respuestas grounded en normativa oficial y datos de mercado con control de cámara/capas/simulación en el 3D, lectura en voz alta y registro de prioridades vecinales por sector.

---

## Arquitectura e integraciones

- **`frontend/`**: React, TypeScript, Vite, Tailwind CSS y Three.js (`@react-three/fiber` + `@react-three/drei`).
- **`backend/`**: Node.js, Express y TypeScript con caché TTL y fallback determinista:
  - **Croma API**: Mapas SII (avalúo fiscal, destino y área homogénea por Rol), Ley Chile y dictámenes de Contraloría.
  - **Firecrawl**: búsqueda en vivo de ordenanzas municipales (PRC/DOM) y referencias de mercado.
  - **LLM (OpenAI-compatible)**: síntesis normativa, optimización de cabida y análisis de fricción vecinal.
  - **ElevenLabs TTS**: síntesis de voz para el Copiloto (con respaldo automático a `speechSynthesis` del navegador).
- **`assets/`**: scripts de generación geoespacial y modelos base.

---

## Inicio rápido

1. Copia `.env.example` a `.env` y configura tus claves de API:
   ```bash
   cp .env.example .env
   ```
2. Instala todas las dependencias (raíz, `backend/` y `frontend/`):
   ```bash
   npm run install:all
   ```
3. Inicia backend (`:8000`) y frontend (`:5173`) en paralelo:
   ```bash
   npm run dev
   ```
4. Verifica tipos y build de producción:
   ```bash
   npm run build
   ```
