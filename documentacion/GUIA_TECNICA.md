# Guía técnica

## 1. Cómo está organizado el código

```
src/app/
  models/app.interface.ts      Modelo de dominio (nombres en snake_case = columnas futuras de Supabase)
  core/
    domain/constants.ts        Deportes, niveles, zonas, reglas (RULES) y etiquetas
    logic/                     Reglas de negocio PURAS (sin Angular ni datos): se pueden mover tal cual al backend
      schedule.ts              Calendario todos contra todos
      standings.ts             Clasificación al vuelo + desempates
      result.ts                Validación de sets y resultados
      availability.ts          Disponibilidad y huecos comunes
      eligibility.ts           ¿Puede este equipo entrar en esta competición?
      game-flow.ts             Máquina de estados del partido, plazos y avisos programados
      notifications.ts         Matriz de notificaciones (textos, destinatarios, push)
      stats.ts · dates.ts · format.ts
    data/
      repositories.ts          CONTRATOS de acceso a datos (clases abstractas)
      data.providers.ts        Elige la implementación (mock hoy, Supabase mañana)
      clock.ts                 Reloj de la app (en mock permite "viajar en el tiempo")
      mock/                    Implementación simulada + datos de demostración
    guards/auth.guard.ts       authGuard, profileGuard, guestGuard, mockOnlyGuard
  services/                    Casos de uso (validan, aplican la lógica y avisan): auth, team, competition, game,
                               notification, push, invite, scheduler, dashboard, sports-center
  pages/ y components/         Pantallas y componentes (solo hablan con los servicios)
```

Principio: **los componentes nunca tocan datos directamente**; hablan con los servicios, y estos con los repositorios.
Cambiar de mock a Supabase es escribir clases nuevas que cumplan los mismos contratos y cambiar `data.providers.ts`.

## 2. Datos simulados

- La configuración está en `src/environments/app.environment.ts` (`useMock`, URL y anon key de Supabase). Se llama así porque el `.gitignore` del proyecto ignora los ficheros llamados `environment.ts`.
- Se guardan en `localStorage` (`sc_mock_db_v2`); la sesión en `sc_mock_session`; el desfase del reloj en `sc_clock_offset_ms`.
- Usuarios de demostración (contraseña `demo1234`): `ana@demo.es` (organiza la liga en curso), `luis@demo.es` (organiza la liga sin empezar), `marta@demo.es` (capitana con una solicitud pendiente), `carla@demo.es`, `pablo@demo.es`, `sofia@demo.es`, `javi@demo.es`, `dani@demo.es`.
- Competiciones de ejemplo: **Liga Pádel Valencia · Otoño** (en curso, con partidos en todos los estados), **Invierno** (3 de 4 equipos, empieza en 5 días), **Copa Amigos** (privada, código `123456`) y **Liga Tenis Valencia** (abierta con aprobación).
- **`/dev`**: cambiar de usuario, avanzar el reloj (+1 h, +1 día, +7 días), ejecutar los procesos automáticos y restaurar los datos. Es la forma de probar plazos de 48 h o avisos de 7 días sin esperar.
- Las contraseñas del mock se guardan en claro en el navegador: **solo para pruebas**.

## 3. Pruebas

```bash
ng test        # 56 tests: lógica de negocio y ciclos completos con datos simulados
```
Guion manual de 10 minutos (usa `/dev` y los usuarios de demostración):
1. `luis` abre **Invierno**: faltan equipos. `carla` apunta **Red Net**. `luis` pulsa **Iniciar ahora** → se genera el calendario.
2. En `/dev`, **+7 días**: llegan los avisos de partido.
3. El **local** (ver el aviso) registra la reserva; el **visitante** la acepta.
4. **+7 días** más: el local introduce el resultado; el visitante lo confirma → la clasificación se actualiza.
5. Repetir con un resultado **discutido** y con un **no presentado**; resolverlos como organizador.
6. `carla` **da de baja** a su equipo en **Otoño**: los rivales pasan a «Descansa».
7. `ana` abre `…/#/login?invite=team-111111` sin sesión: tras entrar, el jugador está en el equipo.

## 4. Siguiente fase: conectar Supabase

### 4.1 Tablas (propuesta; mismos campos que el modelo)
`profiles` · `sport_centers` · `teams` · `team_members` · `competitions` · `competition_entries` · `games` · `notifications` · `push_subscriptions`.
- Identificadores `uuid`. `availability` y `flags` como `jsonb`. `games.booking` y `games.result` como `jsonb` (o columnas).
- Índices: `team_members(player_id)`, `competition_entries(competition_id, status)`, `games(competition_id, status)`, `games(week_start)`, `notifications(user_id, read, created_at desc)`.
- La **clasificación no es una tabla**: se calcula con la función de `standings.ts` (o una vista SQL).

### 4.2 Qué pasa al servidor
| Hoy en el navegador | Mañana en Supabase |
|---|---|
| `CompetitionService.start / tryStart` | Función Postgres `start_competition(id)` (usa la misma lógica de `schedule.ts`) |
| `GameService.proposeBooking / respondBooking / reportResult / confirmResult / disputeResult / reportNoShow / organizerSet*` | Funciones RPC que validan estado y permisos con `game-flow.ts` |
| `GameService.processDue` y `CompetitionService.processDue` | `pg_cron` (cada 5 min) llamando a una Edge Function |
| `NotificationService.notify` para **otros** usuarios | Triggers/funciones de base de datos (RLS impide insertar avisos a otros desde el cliente) |
| `PushService.showLocal` | Web Push: tabla `push_subscriptions` + Edge Function con claves VAPID |

### 4.3 Seguridad (RLS)
- `profiles`: cada usuario lee/edita el suyo; el teléfono solo se expone a rivales y organizadores (vista).
- `teams` / `team_members`: ficha completa solo para miembros activos; búsqueda limitada a campos públicos.
- `competitions`: abiertas visibles; privadas solo por código (función `find_by_code`).
- `games`: lectura para participantes y organizador; escritura solo mediante las funciones RPC.
- `notifications`: cada usuario solo las suyas.

### 4.4 Autenticación
`SupabaseService` ya está preparado con `flowType: 'pkce'` (necesario con rutas por `#`: el retorno de Google llega como `?code=`). Hay que configurar en Supabase las URLs de redirección (`https://…/sportscenterchampionships/`) y, si se activa la **confirmación de email**, ajustar el registro: tras `signUp` no habrá sesión hasta confirmar.

### 4.5 Pasos recomendados
1. Crear el esquema SQL + RLS.
2. Escribir `SupabaseAuthRepository`, `SupabaseProfilesRepository`, etc. en `core/data/supabase/` (mismos contratos).
3. Cambiar `environment.useMock` a `false` y rellenar `supabase.url` y `supabase.anonKey`.
4. Mover las acciones de la tabla 4.2 a funciones RPC, una a una (los tests de `league-lifecycle.spec.ts` sirven como especificación).
5. Programar `pg_cron` y activar Web Push.
