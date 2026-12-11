# App Gasto — Finanzas Personales Multimoneda (Offline-First)

Aplicación multiplataforma (**Web/PWA, Escritorio, Android e iOS**) para administrar cuentas (Binance, Zinli, Wally, PayPal, Banco de Venezuela, Tesoro, Provincial, BNC, efectivo), tarjetas, ingresos, gastos, transferencias multimoneda y deudas.

## Arquitectura del Monorepo
- `packages/shared`: Esquemas Zod, tipos TypeScript, constantes de instituciones venezolanas y funciones de cálculo financiero.
- `apps/api`: Backend REST en **Fastify + TypeScript + Prisma + PostgreSQL (Supabase)** listo para **Render**.
- `apps/web`: Frontend **React + Vite + Tailwind + Dexie.js (IndexedDB offline-first) + PWA**, listo para **Vercel**, **Capacitor (Android/iOS)** y **Tauri v2 (Escritorio)**.

---

## 1. Instalación y Desarrollo Local (con `pnpm`)

```bash
pnpm install
pnpm --filter @app-gasto/shared build
```

### Correr el Frontend (funciona de inmediato en Modo Offline Local)
```bash
pnpm dev:web
```
Abre `http://localhost:5173`.

### Correr el Backend con Supabase
1. Copia `apps/api/.env.example` a `apps/api/.env` y pega tu `DATABASE_URL` (puerto 6543 pooler) y `DIRECT_URL` (puerto 5432 directa) de **Supabase**.
2. Aplica el esquema a PostgreSQL:
   ```bash
   pnpm db:generate
   pnpm db:migrate
   ```
3. Inicia la API:
   ```bash
   pnpm dev:api
   ```
4. Copia `apps/web/.env.example` a `apps/web/.env` apuntando a `http://localhost:4000` (o tu URL de Render).

---

## 2. Despliegue en la Nube
- **Supabase**: Crea un proyecto PostgreSQL y obtén `DATABASE_URL` y `DIRECT_URL`.
- **Render**: Conecta este repositorio; el archivo `render.yaml` ya define el build y start command. Agrega tus variables de entorno de Supabase y `CORS_ORIGIN`.
- **Vercel**: Importa el repositorio con **Root Directory** = `apps/web`, Build Command = `cd ../.. && pnpm --filter @app-gasto/shared build && pnpm --filter @app-gasto/web build`, Output Directory = `dist`, y define `VITE_API_URL` con la URL de tu backend en Render.

---

## 3. Empaquetado Móvil y Escritorio
- **iPhone (iOS sin Mac)**: Abre la URL de Vercel en Safari → *Compartir* → *Agregar a pantalla de inicio* (PWA offline completa).
- **Android (APK con Capacitor)**:
  ```bash
  cd apps/web
  pnpm add @capacitor/core @capacitor/android
  pnpm add -D @capacitor/cli
  pnpm build
  npx cap add android
  npx cap sync android
  npx cap open android
  ```
- **Escritorio Windows/Mac/Linux (Tauri v2)**:
  ```bash
  cd apps/web
  pnpm add -D @tauri-apps/cli
  npx tauri init
  npx tauri build
  ```
