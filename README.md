# URBE 3D · Hack Infra Futuro 2026

Copiloto Territorial 3D para el cuadrante **Plaza Perú / El Golf (Las Condes)** — Track 01: *Sociedad, Ciudades y Territorio (CChC)*.

## Inicio rápido

1. Copia `.env.example` a `.env` y agrega tu `CROMA_API_KEY` (las demás keys son opcionales y se activan automáticamente cuando las agregues):
   ```bash
   cp .env.example .env
   ```
2. Instala dependencias (raíz, `backend/` y `frontend/`):
   ```bash
   npm run install:all
   ```
3. Levanta backend (`:8000`) + frontend (`:5173`) juntos:
   ```bash
   npm run dev
   ```

## Conectar el `.glb` de Blender (Seba)
- Desde la barra superior puedes subir cualquier `.glb` con el botón **"Cargar .glb de Blender"**, o copiarlo como `frontend/public/ciudad.glb` para que cargue automáticamente al abrir la app.
- Si el `.glb` trae objetos nombrados (ej. `plaza_peru`, `manzana_isidora_norte`), los clics y el copiloto IA los resaltan directo en el modelo 3D.
