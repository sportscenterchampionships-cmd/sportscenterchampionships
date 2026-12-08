# Guía técnica

## 1. Cómo está organizado el código

```
src/app/
  models/app.interface.ts      Modelo de dominio (nombres en snake_case = columnas futuras de Supabase)
  core/
    domain/constants.ts        Deportes, niveles por deporte, zonas, reglas (RULES) y etiquetas
    logic/                     Reglas de negocio PURAS (sin Angular ni datos): se pueden mover tal cual al backend
      schedule.ts              Calendario todos contra todos, fechas sin juego y plan de cuadro de torneo
      bracket.ts               Cuadro de un torneo: rondas, ganadores, siguiente ronda y campeón
      standings.ts             Clasificación al vuelo + desempates
      divisions.ts             Escalera de divisiones y plan de ascensos/descensos de la nueva temporada
      result.ts                Validación de sets y resultados
      availability.ts          Disponibilidad (mínimo 3 días y 2 horas) y huecos comunes
      eligibility.ts           ¿Puede este equipo entrar en esta competición? (incluye margen de nivel)
      game-flow.ts             Máquina de estados del partido, aplazamientos, expulsiones, plazos y avisos programados
      notifications.ts         Matriz de notificaciones (textos, destinatarios, push)
      stats.ts · dates.ts · format.ts
    data/
      repositories.ts          CONTRATOS de acceso a datos (clases abstractas)
      data.providers.ts        Elige la implementación (mock hoy, Supabase mañana)
      clock.ts                 Reloj de la app (en mock permite "viajar en el tiempo")
      mock/                    Implementación simulada + datos de demostración
    guards/auth.guard.ts       authGuard, profileGuard, guestGuard, mockOnlyGuard
  services/                    Casos de uso (validan, aplican la lógica y avisan): auth, team, competition, game,
                               notification, push, invite, scheduler, dashboard, sports-center, install, update
  pages/ y components/         Pantallas y componentes (solo hablan con los servicios)
```

Principio: **los componentes nunca tocan datos directamente**; hablan con los servicios, y estos con los repositorios.
Cambiar de mock a Supabase es escribir clases nuevas que cumplan los mismos contratos y cambiar `data.providers.ts`.

## 2. Datos simulados

- La configuración está en `src/environments/app.environment.ts` (`useMock`, URL y anon key de Supabase). Se llama así porque el `.gitignore` del proyecto ignora los ficheros llamados `environment.ts`.
- Se guardan en `localStorage` (`sc_mock_db_v2`, con un número de versión interno); la sesión en `sc_mock_session`; el desfase del reloj en `sc_clock_offset_ms`. Al cambiar la versión de los datos de demostración se reinician solos.
- Usuarios de demostración (contraseña `demo1234`): `ana@demo.es` (organiza la liga en curso y la Segunda división), `luis@demo.es` (organiza la liga sin empezar), `marta@demo.es` (organiza la Copa Amigos y el torneo; capitana con una solicitud pendiente), `carla@demo.es`, `pablo@demo.es` (organiza la liga de tenis), `sofia@demo.es` (su equipo tiene un compañero sin cuenta), `javi@demo.es`, `dani@demo.es`.
- Competiciones de ejemplo:
  - **Liga Pádel Valencia · Otoño** (en curso, con partidos en todos los estados) y su **Segunda división** (enlazada, sin empezar).
  - **Liga Pádel Valencia · Invierno** (3 de 4 equipos, empieza en 5 días, con un periodo sin juego de Navidad).
  - **Copa Amigos** (privada, código `123456`, **reserva el organizador**).
  - **Copa Pádel Valencia** (**torneo** de eliminatorias, 4 equipos inscritos, reserva el organizador).
  - **Liga Tenis Valencia** (abierta con aprobación del organizador).
- **`/dev`**: cambiar de usuario, avanzar el reloj (+1 h, +1 día, +3 días, +7 días), ejecutar los procesos automáticos y restaurar los datos. Es la forma de probar plazos de 48 h, aplazamientos de un mes o avisos de 7 días sin esperar.
- Las contraseñas del mock se guardan en claro en el navegador: **solo para pruebas**.

## 3. Pruebas

```bash
ng test        # 124 tests: lógica de negocio y ciclos completos con datos simulados
```
Guion manual (usa `/dev` y los usuarios de demostración):
1. **Liga con reservas de los equipos:** `luis` abre **Invierno** (faltan equipos). `carla` apunta **Red Net**. `luis` pulsa **Iniciar ahora**. En `/dev`, **+7 días**: llegan los avisos. El **local** registra la reserva, el **visitante** la acepta; **+7 días**: se informa el resultado y se confirma; la clasificación se actualiza.
2. **Reserva del organizador:** `ana` y `marta` apuntan a **Copa Amigos** con el código `123456`; `marta` la inicia y **reserva la pista** del partido: los dos equipos reciben «Pista asignada».
3. **Torneo:** `marta` abre la **Copa Pádel Valencia** y pulsa **Iniciar ahora**. En la pestaña **Cuadro** aparecen las semifinales; como organizadora fija los resultados: se crea sola la final, los eliminados reciben el aviso y, al fijar la final, aparece el campeón.
4. **Aplazamiento:** un capitán abre un partido pendiente de **Otoño** y lo **aplaza**; en `/dev` avanza más de 30 días: el equipo que aplazó pierde.
5. **Expulsión:** como `ana` (organizadora de Otoño), da dos derrotas por incomparecencia seguidas a un mismo equipo: queda «Expulsado» y sus partidos pendientes pasan a «Descansa».
6. **Divisiones:** crea dos ligas enlazadas, termínalas y pulsa **Crear nueva temporada**: los primeros de la inferior suben y los últimos de la superior bajan.
7. **Compañero sin cuenta:** `sofia` abre su equipo y añade/quita un compañero sin cuenta.
8. **Cancelar y reabrir:** `luis` cancela y reabre **Invierno**.
9. **Invitación:** abre `…/#/login?invite=team-111111` sin sesión: tras entrar, el jugador está en el equipo.
10. **Instalar la app:** abre `/` y revisa la guía de instalación (pestañas iPhone/Android).

## 4. Siguiente fase: conectar Supabase

### 4.1 Tablas (propuesta; mismos campos que el modelo)
`profiles` · `sport_centers` · `teams` · `team_members` · `competitions` · `competition_entries` · `games` · `notifications` · `push_subscriptions`.
- Identificadores `uuid`. `availability`, `flags`, `blackout_ranges`, `postponements`, `booking` y `result` como `jsonb` (o columnas).
- `profiles`: `is_guest boolean` y `managed_by uuid`. Los compañeros sin cuenta son perfiles **sin usuario de autenticación** (no tienen fila en `auth.users`): el `id` de `profiles` no puede ser una clave foránea obligatoria a `auth.users`; usa una columna `auth_user_id` nullable.
- `competitions`: `type`, `level numeric(3,2)`, `level_tolerance numeric(3,2)`, `booking_mode`, `upper_competition_id` (autorreferencia), `promote_count`, `relegate_count`, `season`, `blackout_ranges`, `flags` (incluye `bracket` y `champion_team_id`).
- `competition_entries.status`: `pending | accepted | rejected | withdrawn | expelled`.
- `games`: `slot`, `original_week_start`, `postponements`, `postponed_by_team_id`, `flags` (incluye `advances_team_id`), `result.walkover_reason`.
- Índices: `team_members(player_id)`, `competition_entries(competition_id, status)`, `games(competition_id, status)`, `games(week_start)`, `competitions(upper_competition_id)`, `notifications(user_id, read, created_at desc)`.
- La **clasificación no es una tabla**: se calcula con la función de `standings.ts` (o una vista SQL).

### 4.2 Qué pasa al servidor
| Hoy en el navegador | Mañana en Supabase |
|---|---|
| `CompetitionService.start / tryStart` (liga y torneo) | Función Postgres `start_competition(id)` (misma lógica de `schedule.ts` y `bracket.ts`) |
| `CompetitionService.advanceTournament` | Función invocada tras cada partido cerrado |
| `CompetitionService.startNextSeason` | Función `start_next_season(id, fecha)` (`divisions.ts`) |
| `GameService.proposeBooking / respondBooking / organizerBook / postpone / reportResult / confirmResult / disputeResult / reportNoShow / organizerSet*` | Funciones RPC que validan estado y permisos con `game-flow.ts` |
| `GameService.processDue` y `CompetitionService.processDue` | `pg_cron` (cada 5 min) llamando a una Edge Function (incluye derrotas por aplazamiento y expulsiones) |
| `NotificationService.notify` para **otros** usuarios | Triggers/funciones de base de datos (RLS impide insertar avisos a otros desde el cliente); los perfiles `is_guest` se excluyen |
| `PushService.showLocal` | Web Push: tabla `push_subscriptions` + Edge Function con claves VAPID |

### 4.3 Seguridad (RLS)
- `profiles`: cada usuario lee/edita el suyo; el teléfono solo se expone a rivales y organizadores (vista); el capitán gestiona los perfiles `is_guest` de su equipo (`managed_by`).
- `teams` / `team_members`: ficha completa solo para miembros activos; búsqueda limitada a campos públicos.
- `competitions`: abiertas visibles; privadas solo por código (función `find_by_code`); solo el organizador edita.
- `games`: lectura para participantes y organizador; escritura solo mediante las funciones RPC.
- `notifications`: cada usuario solo las suyas.

### 4.4 Autenticación
`SupabaseService` ya está preparado con `flowType: 'pkce'` (necesario con rutas por `#`: el retorno de Google llega como `?code=`). Hay que configurar en Supabase las URLs de redirección (`https://…/sportscenterchampionships/`) y, si se activa la **confirmación de email**, ajustar el registro: tras `signUp` no habrá sesión hasta confirmar.

### 4.5 Pasos recomendados
1. Crear el esquema SQL + RLS.
2. Escribir `SupabaseAuthRepository`, `SupabaseProfilesRepository`, etc. en `core/data/supabase/` (mismos contratos).
3. Cambiar `environment.useMock` a `false` y rellenar `supabase.url` y `supabase.anonKey`.
4. Mover las acciones de la tabla 4.2 a funciones RPC, una a una (los tests de `league-lifecycle.spec.ts` y `features-scenarios.spec.ts` sirven como especificación).
5. Programar `pg_cron` y activar Web Push.

## 5. PWA

- `ngsw-config.json` + `manifest.webmanifest` + iconos en `assets/icons/pwa/`.
- `InstallService` detecta plataforma, si la app ya está instalada y el evento `beforeinstallprompt`; `InstallGuideComponent` muestra la guía de instalación (ilustraciones SVG en `assets/images/install/`).
- `UpdateService` + `UpdateBannerComponent` avisan de versiones nuevas (`SwUpdate`); en desarrollo el service worker está desactivado.
