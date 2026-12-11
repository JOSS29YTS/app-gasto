# Plan Maestro de Arquitectura: App de Gestión de Gastos y Finanzas Personales

Este documento define los requerimientos, la arquitectura técnica, el stack de lenguajes y herramientas, el modelo de base de datos (Entidad-Relación), la estrategia *offline-first* y el plan de empaquetado multiplataforma antes de escribir código.

---

## 1. Visión del Producto y Contexto

Una aplicación moderna, rápida y **offline-first** para administrar finanzas personales, diseñada para ser usada por ti, tus amigos y tu familia (cada usuario con su cuenta privada), y pensada específicamente para la realidad financiera multimoneda de **Venezuela**:

- **Múltiples cuentas y plataformas**: bancos nacionales (BDV, Tesoro, Provincial, BNC, Banesco, Mercantil), billeteras digitales y crypto (Binance, Zinli, Wally, PayPal) y efectivo (USD, Bs., EUR).
- **Control de tarjetas**: registrar tarjetas de débito, prepagadas (Zinli/Wally) y crédito asociadas a tus cuentas para saber exactamente **cuánto tienes disponible, cuánto has gastado y cuánto debes**.
- **Multimoneda real con snapshot de tasa**: soporte nativo para `VES` (Bs.), `USD`, `USDT` y `EUR`, registrando la tasa de cambio del momento (BCV, Binance P2P o manual) en cada operación para que la variación cambiaria nunca distorsione tus reportes históricos.
- **Offline-first**: permite registrar gastos, ingresos y pagos de deudas sin conexión a internet (cortes eléctricos o falta de datos) y sincroniza automáticamente al recuperar conexión.

---

## 2. Requerimientos

### 2.1 Requerimientos Funcionales — Fase 1 (MVP Sólido)
1. **Autenticación y Multiusuario**:
   - Registro e inicio de sesión seguro (correo + contraseña).
   - Aislamiento total de datos por usuario (cada amigo/familiar ve solo sus finanzas).
   - Configuración de moneda principal de visualización (ej. USD) y moneda secundaria (ej. VES).
2. **Gestión de Cuentas y Billeteras**:
   - Crear, editar y archivar cuentas por tipo: `BANK` (BDV, Tesoro, Provincial, BNC...), `WALLET` (Zinli, Wally, PayPal), `CRYPTO` (Binance), `CASH` (Efectivo).
   - Cada cuenta tiene su moneda base (`VES`, `USD`, `USDT`, `EUR`), saldo inicial, saldo actual calculado, color e ícono identificador.
3. **Gestión de Tarjetas**:
   - Registrar múltiples tarjetas (débito, prepagada, crédito) vinculadas a una cuenta o independientes.
   - Guardar solo metadatos seguros: alias (ej. *"Zinli Virtual"*, *"BDV Maestro"*), últimos 4 dígitos, red (Visa/Mastercard/Maestro), fecha de vencimiento (MM/AA), límite de crédito y días de corte/pago (si es crédito). **Nunca almacenar CVV ni el número completo.**
   - Ver resumen por tarjeta: gasto del mes y saldo disponible/utilizado.
4. **Registro de Transacciones (Ingresos, Gastos y Transferencias)**:
   - **Ingreso**: suma al saldo de la cuenta destino.
   - **Gasto**: resta del saldo de la cuenta origen (y opcionalmente se asocia a una tarjeta específica).
   - **Transferencia / Cambio de divisa**: mueve dinero entre dos cuentas propias (ej. vender USDT en Binance y recibir Bs. en BDV), soportando diferente moneda origen/destino y comisión.
   - Categorías personalizables (Comida, Transporte, Servicios, Salud, Compras, Salario, Freelance, etc.) con íconos y colores.
   - Registro del monto original, moneda y tasa de cambio aplicada al momento.
5. **Gestión de Deudas y Préstamos**:
   - Dos direcciones claras: **Debo (Pasivo)** y **Me deben (Activo)**.
   - Registrar persona/entidad, monto total, moneda, fecha límite opcional y notas.
   - **Abonos parciales**: cada abono genera automáticamente una transacción vinculada a la cuenta con la que pagaste o cobraste, actualizando el saldo pendiente de la deuda hasta marcarla como `PAID`.
6. **Dashboard y Reportes Esenciales**:
   - Patrimonio total consolidado (en USD y su equivalente en Bs. según tasa actual).
   - Balance por cuenta y resumen de tarjetas.
   - Total gastado vs. ingresado en el mes actual, y desglose por categoría (gráficos).
   - Resumen rápido de "Cuánto debo" vs. "Cuánto me deben".
7. **Sincronización Offline-First**:
   - Funcionar 100% sin internet para consultar y crear/editar registros.
   - Indicador visual de estado (`Sincronizado`, `Pendiente de subir`, `Sin conexión`).

### 2.2 Requerimientos Funcionales — Fase 2 (Post-MVP)
- Presupuestos mensuales por categoría con alertas visuales.
- Gastos e ingresos recurrentes (suscripciones, alquiler, internet).
- Exportación de reportes a CSV / Excel / PDF.
- Consulta automática de tasa BCV / referencia desde el backend (con caché).
- Espacios compartidos opcionales (ej. finanzas en pareja o gastos de casa).

### 2.3 Requerimientos No Funcionales
- **Precisión financiera**: nunca usar `float` para dinero; usar `DECIMAL(18, 4)` en PostgreSQL y aritmética segura (centavos o `Decimal.js`).
- **Seguridad**: contraseñas hasheadas con `Argon2id` o `bcrypt`, JWT de acceso corto (15 min) + Refresh Token seguro, validación estricta de payloads con `Zod`, HTTPS obligatorio.
- **Resiliencia ante "cold starts" de Render**: la UI responde al instante leyendo de la base local (IndexedDB) y sincroniza en segundo plano cuando el servidor en Render despierta.
- **UX móvil y escritorio**: diseño responsivo (barra inferior en móvil, barra lateral en escritorio/web), modo claro y oscuro, registro rápido de un gasto en menos de 5 segundos.

---

## 3. Stack Tecnológico y Lenguajes

Usaremos **TypeScript de extremo a extremo** en un **Monorepo** para compartir tipos, esquemas de validación (`Zod`) y lógica de cálculo financiero entre Frontend, Backend y plataformas empaquetadas.

| Capa | Tecnología | Justificación |
| :--- | :--- | :--- |
| **Lenguaje Principal** | **TypeScript 5+** | Tipado estricto compartido entre cliente y servidor; reduce bugs en cálculos financieros. |
| **Monorepo** | **pnpm Workspaces + Turborepo** | Rápido, liviano y permite un paquete `packages/shared` con tipos y validadores comunes. |
| **Frontend (UI única)** | **React 19 + Vite** | Ecosistema que ya conoces, compilación ultrarrápida y base compatible con Web, Capacitor y Tauri. |
| **Estilos y Componentes** | **Tailwind CSS + shadcn/ui + Lucide Icons** | UI limpia, accesible, personalizable, con modo oscuro nativo y excelente apariencia en móvil y escritorio. |
| **Estado y Datos Locales (Offline)** | **Dexie.js (IndexedDB) + TanStack Query + Zustand** | Dexie almacena toda la copia local en el navegador/WebView; TanStack Query gestiona estado remoto/sync; Zustand estado de UI. |
| **Gráficos** | **Recharts** | Ligero, responsivo y nativo para React. |
| **Backend API** | **Node.js + Fastify + TypeScript** | Más rápido y consume mucha menos RAM que NestJS/Express, ideal para los límites de memoria de **Render**. |
| **ORM y Migraciones** | **Prisma ORM** | Tipado automático desde el esquema SQL, migraciones seguras y excelente integración con PostgreSQL/Supabase. |
| **Validación** | **Zod** | Un solo esquema valida formularios en React y endpoints en Fastify. |
| **Base de Datos Remota** | **PostgreSQL en Supabase** | Base de datos relacional robusta, gratuita para empezar, con respaldos y Connection Pooler (Supavisor). |
| **Empaquetado Móvil** | **Capacitor (Ionic)** | Envuelve la app React en contenedores nativos Android e iOS con acceso a biometría, cámara, notificaciones y almacenamiento seguro. |
| **Empaquetado Escritorio** | **Tauri v2 (Rust + WebView)** | Genera instaladores nativos (`.exe`/`.msi`, `.dmg`, `.AppImage`) de ~10–15 MB (vs ~150 MB de Electron) con bajísimo consumo de RAM. |
| **Hosting** | **Vercel (Web) + Render (API) + Supabase (DB)** | Tu arquitectura objetivo: gratuita/económica para arrancar y fácil de escalar. |

> [!TIP]
> **¿Por qué Fastify y no NestJS para este caso?**
> En Render (especialmente en el plan Free o Starter de 512 MB de RAM), **Fastify** arranca en milisegundos y usa muy poca memoria, lo que reduce drásticamente el tiempo de "despertar" del servidor. Además, mantiene una arquitectura limpia por módulos (`auth`, `accounts`, `cards`, `transactions`, `debts`, `sync`) sin el peso extra de decoradores complejos.

---

## 4. Arquitectura del Sistema

```mermaid
flowchart TD
    subgraph Clientes["Clientes Multiplataforma (1 solo código React + TS)"]
        Web["Web / PWA\n(Vercel)"]
        Desktop["Escritorio Win/Mac/Linux\n(Tauri v2)"]
        Mobile["Móvil Android / iOS\n(Capacitor)"]
    end

    subgraph LocalLayer["Capa Local Offline-First (en cada dispositivo)"]
        UI["React UI + Tailwind + shadcn/ui"]
        LocalDB[("IndexedDB / Dexie.js\nCopia local + Cola Outbox")]
        SyncEngine["Motor de Sincronización\n(Push / Pull incremental)"]
    end

    subgraph Cloud["Infraestructura Cloud"]
        API["Backend API REST\nFastify + TypeScript + Prisma\n(Render)"]
        DB[("PostgreSQL\n(Supabase + Pooler)")]
    end

    Web --> UI
    Desktop --> UI
    Mobile --> UI

    UI <--> LocalDB
    LocalDB <--> SyncEngine
    SyncEngine <-- "HTTPS + JWT\n(/api/sync/push & /pull)" --> API
    API <--> DB
```

### Principios Arquitectónicos Clave
1. **Local-First en lectura y escritura**: Cuando registras un gasto, se guarda inmediatamente en **IndexedDB (Dexie)** con un `UUID v4` generado en el cliente. La interfaz se actualiza en `< 20ms`, haya o no internet.
2. **Cola de Sincronización (`sync_outbox`)**: Cada creación, edición o borrado lógico (`deletedAt`) se encola en `sync_outbox`. Cuando hay conexión, el `SyncEngine` envía el lote a `/api/v1/sync/push` y solicita cambios de otros dispositivos mediante `/api/v1/sync/pull?since=<timestamp>`.
3. **Borrado Lógico (Soft Delete)**: Ningún registro se borra físicamente de inmediato; se marca con `deleted_at`. Así otros dispositivos del mismo usuario (ej. tu PC y tu teléfono) saben que deben eliminar ese registro al sincronizar.
4. **Resolución de Conflictos**: Estrategia **Last-Write-Wins (LWW)** basada en `updated_at` y `version`, más idempotencia por `id` (UUID) para que enviar una operación dos veces nunca duplique un gasto ni descuadre un saldo.

---

## 5. Modelo de Base de Datos (Entidad-Relación)

```mermaid
erDiagram
    USERS ||--o{ ACCOUNTS : "posee"
    USERS ||--o{ CARDS : "registra"
    USERS ||--o{ CATEGORIES : "define"
    USERS ||--o{ TRANSACTIONS : "realiza"
    USERS ||--o{ DEBTS : "gestiona"
    USERS ||--o{ EXCHANGE_RATES : "registra"
    USERS ||--o{ REFRESH_TOKENS : "mantiene"

    ACCOUNTS ||--o{ CARDS : "vincula"
    ACCOUNTS ||--o{ TRANSACTIONS : "origen"
    ACCOUNTS ||--o{ TRANSACTIONS : "destino_transferencia"
    CARDS ||--o{ TRANSACTIONS : "usada_en"
    CATEGORIES ||--o{ TRANSACTIONS : "clasifica"

    DEBTS ||--o{ DEBT_PAYMENTS : "tiene_abonos"
    TRANSACTIONS ||--o| DEBT_PAYMENTS : "respalda"

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string full_name
        string primary_currency
        string secondary_currency
        timestamp created_at
        timestamp updated_at
    }

    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        string token_hash
        string device_info
        timestamp expires_at
        timestamp revoked_at
        timestamp created_at
    }

    EXCHANGE_RATES {
        uuid id PK
        uuid user_id FK
        string base_currency
        string quote_currency
        decimal rate
        string source
        timestamp effective_at
        timestamp created_at
    }

    ACCOUNTS {
        uuid id PK
        uuid user_id FK
        string name
        string institution
        string account_type
        string currency
        decimal initial_balance
        string color
        string icon
        boolean is_archived
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at
    }

    CARDS {
        uuid id PK
        uuid user_id FK
        uuid account_id FK
        string alias
        string card_type
        string brand
        string last_four
        string currency
        decimal credit_limit
        int billing_day
        int due_day
        string expiry_month_year
        string color
        boolean is_active
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at
    }

    CATEGORIES {
        uuid id PK
        uuid user_id FK
        string name
        string type
        string icon
        string color
        boolean is_default
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at
    }

    TRANSACTIONS {
        uuid id PK
        uuid user_id FK
        uuid account_id FK
        uuid destination_account_id FK
        uuid card_id FK
        uuid category_id FK
        string type
        decimal amount
        string currency
        decimal destination_amount
        string destination_currency
        decimal exchange_rate
        decimal fee_amount
        string description
        string notes
        timestamp transaction_date
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at
    }

    DEBTS {
        uuid id PK
        uuid user_id FK
        string direction
        string person_name
        string description
        decimal total_amount
        string currency
        string status
        timestamp start_date
        timestamp due_date
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at
    }

    DEBT_PAYMENTS {
        uuid id PK
        uuid debt_id FK
        uuid transaction_id FK
        decimal amount
        decimal exchange_rate
        timestamp payment_date
        string notes
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at
    }
```

### Decisiones Clave del Modelo de Datos
1. **Saldos siempre consistentes (Calculados, no propensos a descuadres)**:
   - El saldo actual de una cuenta se calcula como:
     $$\text{Saldo Actual} = \text{initial\_balance} + \sum \text{Ingresos} - \sum \text{Gastos} - \sum \text{Transferencias Salientes} + \sum \text{Transferencias Entrantes}$$
   - Esto evita inconsistencias al editar o sincronizar transacciones offline fuera de orden.
2. **Instituciones y Plataformas Preconfiguradas (Catálogo en UI)**:
   - Al crear una cuenta, el usuario elige de plantillas listas (con ícono y color): **Binance, Zinli, Wally, PayPal, Banco de Venezuela, Tesoro, Provincial, BNC, Banesco, Mercantil, Efectivo USD, Efectivo Bs.** o crea una personalizada.
3. **Transferencias Multimoneda**:
   - `TRANSACTIONS` incluye `destination_account_id`, `destination_amount`, `destination_currency`, `exchange_rate` y `fee_amount`. Ejemplo: pasas `100 USDT` de **Binance** a **Banco de Venezuela** recibiendo `Bs. 4.850` con tasa `48.50` y comisión `0`. Todo queda registrado en una sola operación atómica.
4. **Deudas vinculadas a Transacciones**:
   - Cuando pagas una parte de una deuda (`DEBT_PAYMENTS`), se crea una transacción (`EXPENSE` si pagaste lo que debías, o `INCOME` si te pagaron lo que te debían) vinculada a la cuenta real. Así tu saldo bancario y tu deuda siempre cuadran.
5. **Índices estratégicos en PostgreSQL**:
   - Índices compuestos `(user_id, updated_at)` en todas las tablas sincronizables para que el `pull` incremental sea instantáneo.
   - Índice `(user_id, transaction_date DESC)` en `TRANSACTIONS` para acelerar reportes mensuales.

---

## 6. Estructura del Monorepo

```text
app-gasto/
├── package.json                 # Workspaces y scripts raíz
├── pnpm-workspace.yaml
├── turbo.json
├── packages/
│   └── shared/                  # Código compartido Frontend <-> Backend
│       ├── src/
│       │   ├── schemas/         # Esquemas Zod (Account, Card, Transaction, Debt, Sync)
│       │   ├── types/           # Tipos TypeScript inferidos de Zod
│       │   ├── constants/       # Instituciones (BDV, Zinli, Binance...), monedas, categorías default
│       │   └── utils/           # Helpers de cálculo de saldo y conversión multimoneda
├── apps/
│   ├── api/                     # Backend Fastify + Prisma (Despliegue en Render)
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── migrations/
│   │   └── src/
│   │       ├── modules/         # auth, accounts, cards, transactions, debts, sync, rates
│   │       ├── plugins/         # jwt, cors, rate-limit, prisma
│   │       └── server.ts
│   └── web/                     # Frontend React + Vite (Web, Capacitor y Tauri)
│       ├── src/
│       │   ├── db/              # Dexie.js (IndexedDB) + SyncEngine
│       │   ├── features/        # dashboard, accounts, cards, transactions, debts, auth
│       │   ├── components/      # UI reusable (shadcn/ui)
│       │   └── lib/             # API client, formatters, hooks
│       ├── android/             # Proyecto nativo generado por Capacitor
│       ├── ios/                 # Proyecto nativo generado por Capacitor
│       └── src-tauri/           # Proyecto nativo de escritorio generado por Tauri v2
```

---

## 7. Estrategia de Empaquetado y Despliegue

### 7.1 Base de Datos (Supabase)
- Crear proyecto en Supabase (PostgreSQL).
- Configurar **dos URLs de conexión** para Prisma:
  - `DATABASE_URL`: apuntando al **Transaction Pooler (puerto 6543)** con `?pgbouncer=true` para el runtime en Render.
  - `DIRECT_URL`: apuntando a la conexión directa (puerto 5432) para correr `prisma migrate deploy`.

### 7.2 Backend API (Render)
- Servicio **Web Service** conectado al repositorio Git (directorio `apps/api`).
- Build command: `pnpm install && pnpm --filter @app-gasto/shared build && pnpm --filter @app-gasto/api build && pnpm --filter @app-gasto/api prisma migrate deploy`.
- Start command: `node apps/api/dist/server.js`.
- Variables de entorno: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGIN`.

### 7.3 Web y PWA (Vercel)
- Despliegue automático desde `apps/web`.
- Configurar `vite-plugin-pwa` (Service Worker + Manifest) para que pueda **instalarse directamente desde el navegador** en cualquier dispositivo (especialmente útil para iPhone sin pagar licencia de Apple).

### 7.4 Android (Capacitor)
- Comandos: `pnpm build` -> `npx cap sync android` -> abrir en Android Studio.
- **Distribución para amigos y familia**: puedes generar un `.apk` firmado y compartirlo directamente por WhatsApp/Telegram (gratis, sin pagar la cuenta de Google Play de \$25). Si luego quieres publicarla en Play Store, se genera un `.aab`.

### 7.5 iOS / iPhone (Capacitor + Alternativa PWA)
> [!IMPORTANT]
> **Requisito importante para iPhone (iOS)**:
> Para compilar una app nativa `.ipa` con Capacitor se necesita una **Mac con Xcode** y, para distribuirla a amigos/familia por TestFlight o App Store, una cuenta **Apple Developer (\$99/año)**.
> **Solución práctica inmediata**: Gracias a que nuestra app Web en Vercel será una **PWA completa con IndexedDB offline**, tus amigos y familiares con iPhone pueden abrir el enlace en Safari → *"Compartir"* → *"Agregar a pantalla de inicio"* y usarla como app nativa a pantalla completa y sin internet **a costo \$0**, dejando la compilación nativa en Xcode lista para cuando decidas dar ese paso.

### 7.6 Escritorio — Windows, macOS y Linux (Tauri v2)
- Desde `apps/web`, Tauri empaqueta el mismo build de Vite en un ejecutable nativo ligero:
  - **Windows** (tu entorno actual): genera `.msi` y `.exe` (NSIS) directamente desde tu PC.
  - **macOS / Linux**: se puede compilar automáticamente gratis usando **GitHub Actions** (`tauri-apps/tauri-action`) sin necesidad de tener Mac ni Linux.
- Requisito previo en Windows: instalar Rust (`rustup`) y Microsoft C++ Build Tools (solo cuando lleguemos a la fase de empaquetado de escritorio).

---

## 8. Hoja de Ruta de Desarrollo (Por Fases)

1. **Fase 0 — Inicialización del Monorepo**: Configurar `pnpm`, `Turborepo`, `packages/shared`, `apps/api` y `apps/web`, linting y variables de entorno.
2. **Fase 1 — Base de Datos y Backend Core**: Esquema Prisma completo en Supabase, migraciones, módulo de Autenticación (JWT + Refresh) y endpoints CRUD + `/sync/push` y `/sync/pull`.
3. **Fase 2 — Base Local Offline-First en Frontend**: Configurar Dexie.js (IndexedDB), motor de sincronización con cola `outbox` y sistema de autenticación en React.
4. **Fase 3 — UI Principal y Flujos Financieros**:
   - Dashboard consolidado (USD/Bs.) y selector de tasa de cambio.
   - Módulo de Cuentas y Billeteras (con plantillas de bancos venezolanos y wallets).
   - Módulo de Tarjetas (débito/prepagada/crédito + gasto por tarjeta).
   - Módulo de Transacciones (ingresos, gastos, transferencias multimoneda).
   - Módulo de Deudas y Abonos parciales.
5. **Fase 4 — Despliegue Cloud y PWA**: Subir DB a Supabase, API a Render y Web/PWA a Vercel. Pruebas con múltiples cuentas y pruebas offline/online.
6. **Fase 5 — Empaquetado Nativo**: Generar APK de Android con Capacitor e instalador `.exe`/`.msi` de Windows con Tauri v2.

---

## Puntos a Confirmar Antes de Empezar a Codear

Por favor revisa este plan y dime si quieres ajustar algo antes de pasar a la **Fase 0**:
1. ¿Te parece bien usar **Fastify** para el backend (más rápido y liviano en Render) o prefieres **NestJS**?
2. ¿Tienes ya creadas las cuentas en **Supabase, Render y Vercel**, o arrancamos primero desarrollando 100% en local y conectamos la nube en la Fase 4?
3. ¿Te gustaría agregar alguna entidad o funcionalidad extra al modelo de datos (por ejemplo, **presupuestos mensuales** o **gastos recurrentes**) desde la Fase 1, o preferimos dejarlo limpio para el MVP y sumarlo en la Fase 2?
