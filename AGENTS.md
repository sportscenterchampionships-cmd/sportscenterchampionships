# Guía de trabajo de Sportify

Este archivo es la referencia principal para cualquier persona o IA que cambie la app. Describe el código actual, no una arquitectura futura. Antes de editar, revisar también los contratos de `src/app/models/app.interface.ts` y los repositorios de `src/app/core/data/repositories.ts`.

## Estado actual

- Frontend Angular 21, standalone components, TypeScript estricto y Angular Router con hash location.
- La app usa Supabase: `src/environments/app.environment.ts` tiene `useMock: false` y solo la URL/clave publishable pública. Firebase Web conserva la inicialización local del usuario.
- Supabase remoto tiene las migraciones 00–16: esquema relacional, RLS, perfiles/auth, Storage de avatares, comandos de equipos/competiciones/partidos, tarjetas públicas limitadas de equipos activos, búsqueda privada por código, baja de cuenta, ciclo de competición, bloqueo de scheduler, expulsión por incomparecencias, temporada siguiente atómica y control de escrituras obsoletas de partidos sin acceso al comando interno.
- `provideData()` conecta los repositorios Supabase de Auth, perfiles, centros, equipos, competiciones, partidos y notificaciones. Edge Functions desplegadas: `team-commands`, `competition-commands`, `game-commands`, `notification-commands`, `delete-account` y `scheduled-tasks`.
- Supabase Cron ejecuta `scheduled-tasks` cada cinco minutos; la función usa un secreto propio almacenado en Secrets/Vault y un lease en Postgres. FCM registra tokens con RPC autenticadas, encola notificaciones con un trigger SQL y envía desde `scheduled-tasks`. La migración 17 y el envío HTTP v1 están desplegados; la recepción real aún requiere validación en navegador/dispositivo.
- `README.md` resume funcionalidades y arquitectura vigentes. No contiene un esquema SQL; para tipos de dominio manda `src/app/models/app.interface.ts` y para acceso a datos manda `src/app/core/data/repositories.ts`.
- El diseño es móvil primero; los listados y formularios deben seguir funcionando en escritorio.

## Mapa del código

- `src/app/app.routes.ts`: rutas, lazy loading y guards.
- `src/app/core/guards/auth.guard.ts`: sesión, perfil completo y rutas de invitado.
- `src/app/models/app.interface.ts`: modelo de dominio compartido. Fechas de jornada son `YYYY-MM-DD`; horas de partido son hora local `YYYY-MM-DDTHH:mm`; auditoría usa ISO UTC.
- `src/app/core/domain/constants.ts`: deportes, niveles, categorías, etiquetas y reglas por defecto.
- `src/app/core/logic/`: reglas puras de disponibilidad, calendario, resultados, estados, clasificación, divisiones y notificaciones.
- `src/app/services/`: casos de uso. La UI debe llamar aquí y no escribir directamente en repositorios.
- `src/app/core/data/repositories.ts`: contratos abstractos de persistencia.
- `src/app/core/data/mock/`: implementación local de esos contratos y datos demo.
- `src/app/core/data/data.providers.ts`: selección entre repositorios mock y Supabase.
- `src/app/core/data/database.types.ts`: tipos generados desde el esquema Supabase remoto.
- `supabase/migrations/`: única fuente reproducible del esquema y comandos SQL.
- `supabase/functions/`: comandos autenticados y proceso programado; el scheduler usa `service_role` solo en Edge.
- `src/app/services/scheduler/scheduler.service.ts`: simulación local de tareas periódicas; no es un backend fiable.
- `README.md`: estado y funciones visibles del producto, comandos locales y objetivo de backend.

### Rutas de usuario

- `/`: portada pública Sportify; los CTA dependen de si hay sesión.
- `/dashboard`: inicio, equipos y competiciones mediante `?view=teams|competitions`.
- `/games`: partidos de equipos con membresía activa; filtros de estado y equipo.
- `/notifications`: bandeja de avisos.
- `/team`, `/team/join`, `/team/:id`, `/team/:id/edit`: alta, búsqueda/unión, detalle y edición.
- `/competition`, `/competition/join`, `/competition/:id`, `/competition/:id/edit`: alta, búsqueda/unión, detalle y edición.
- `/game/:id`: detalle y acciones del partido.
- `/classification/:id`: clasificación independiente; también se incrusta en competiciones.
- `/dev`: herramientas de datos y reloj, protegidas por `mockOnlyGuard`.

## Reglas que no se deben romper

### Sesión y perfiles

- Las rutas de trabajo exigen sesión y nombre de perfil (`authGuard` + `profileGuard`). Login y registro son solo para invitados.
- Un capitán es una membresía activa con `role: 'captain'`; las comprobaciones del servicio son necesarias aunque la UI oculte botones.
- Un perfil invitado (`is_guest`) representa un compañero sin cuenta, lo gestiona el capitán y no recibe notificaciones.
- `AuthService.apply()` y `NotificationService.refresh()` protegen contra respuestas tardías de sesiones anteriores; conservar esas invalidaciones al modificar autenticación.

### Equipos

- Solo Pádel y Tenis están activos. Pádel admite niveles 2,00–5,00 de 0,25 en 0,25; Tenis niveles 1–4.
- Cada equipo tiene centro de juego; su zona se deriva de ese centro.
- Disponibilidad válida: al menos 3 días activos y 2 horas en cada día activo.
- El equipo debe tener al menos 2 jugadores activos para Pádel y 1 para Tenis al inscribirse/iniciar competición.
- En una competición activa, deporte, categoría, nivel y zona del equipo no se pueden cambiar.
- El capitán debe transferir el rol a otra cuenta activa antes de salir; si ya no quedan cuentas activas, se disuelve el equipo y sale de sus competiciones.

### Competiciones

- Estados: `enrolling -> running -> finished`; se puede cancelar y reabrir conservando `cancelled_from`.
- Tipos: liga (`league`) y torneo de eliminatorias (`tournament`). Liga: 2–32 equipos; torneo: 4–16; torneo siempre es partido único.
- Acceso abierto permite búsqueda y puede pedir aprobación. Acceso privado no aparece en búsquedas y requiere código de 6 cifras para unirse.
- Categoría de competición `mixed` admite equipos `mixed`, `male` y `female`. Una competición `male` o `female` exige coincidencia exacta.
- Deporte, nivel/margen, zona, mínimo de jugadores, plazas, duplicados y jugadores inscritos en dos equipos se validan en `checkEligibility()` y `CompetitionService`.
- El calendario salta una semana solo si sus siete días están cubiertos por periodos sin juego. La primera jornada empieza al menos una semana después de la fecha de inicio.
- Las divisiones solo enlazan ligas del mismo deporte, categoría, zona y organizador, sin ciclos; la liga superior debe tener nivel igual o mayor.
- La clasificación se calcula desde resultados cerrados; no es una tabla persistida.

### Partidos

- Las acciones válidas dependen del estado y del rol/contexto; mantener `availableActions()` como fuente para UI y validación de `GameService.prep()`.
- Modo de reserva `teams`: reserva el local y el rival acepta/rechaza. Modo `organizer`: reserva el organizador.
- Resultados: mejor de 3 sets; set normal 6-x (x≤4), 7-5 o 7-6; el tercer set puede ser súper tie-break. El rival confirma o disputa.
- Aplazamientos: semanas disponibles hasta 30 días después de la semana original; si vence, pierde quien aplazó.
- Incomparecencias: 2 seguidas o 3 totales expulsan de una liga; no cuentan los walkover por aplazamiento.
- La lista Mis partidos debe limitarse a partidos con `my_team_id`; el organizador dispone de sus tareas desde el dashboard.

### Notificaciones y tareas automáticas

- `NotificationService.notify()` centraliza destinatarios y excluye actores/compañeros guest.
- Recordatorios, aceptación automática y arranque de competiciones se ejecutan hoy desde `SchedulerService` cada 30 segundos mientras un navegador autenticado está abierto.
- Ese scheduler **no garantiza ejecución en segundo plano**, consistencia entre dispositivos ni una sola ejecución. En producción, mover tareas a Supabase/Edge/cron y hacer las transiciones idempotentes.
- En modo mock los pushes son notificaciones locales. En Supabase, el navegador obtiene un token FCM y lo registra mediante RPC; la cola solo recibe notificaciones cuyo perfil tiene `push_enabled` y el envío remoto sale desde la Edge Function.

## Supabase activo y trabajo que falta

No hacer que componentes accedan directamente al cliente Supabase. Mantener servicios y repositorios como fronteras.

- Guards mejoran UX, pero **no son seguridad**: las RPC/RLS vuelven a validar usuario, membresía, capitanía, organizador, códigos y elegibilidad.
- El cliente usa la clave publishable; nunca agregar `service_role` ni secretos a Angular.
- Las lecturas de equipos para búsqueda usan tarjetas limitadas solo de equipos activos públicos; la ficha privada del equipo exige pertenencia activa. Las competiciones privadas se consultan por código y devuelven ficha completa según la decisión del producto.
- La operación de nueva temporada calcula ascensos/descensos desde la clasificación visible y envía el plan a una RPC que valida la escalera y ejecuta la creación de temporadas e inscripciones en una transacción.
- Antes de dar por terminado el backend, validar con cuentas reales los flujos de Google/email, permisos RLS, creación/edición, inscripciones, todos los estados de partido, baja de cuenta y ciclos de competición. No afirmar que esos recorridos están cubiertos por pruebas automáticas.
- La integración FCM está implementada y desplegada: dispositivos, preferencias, limpieza de tokens inválidos, outbox/reintentos e integración HTTP v1. Validar permisos, foreground/background y apertura del enlace en dispositivos reales.

## Forma de trabajar y verificar

- Mantener reglas de negocio en `core/logic` o servicios, no duplicarlas en templates.
- Al cambiar una regla, buscar todos sus usos con `rg` y revisar UI, servicio, repositorio mock y escenarios de ciclo de vida.
- No borrar datos o tests de demo para hacer que un caso pase. Preservar el estado de trabajo existente.
- Verificaciones habituales: `npx tsc --noEmit -p tsconfig.app.json`, `npx ngc -p tsconfig.app.json --noEmit`, `npm test -- --watch=false --browsers=ChromeHeadless`, `npm run build`.
- En la auditoría de 2027-01-01, `ngc` y TypeScript finalizaron correctamente. `npm run build` y Karma abortaron dentro de esbuild con código 134 y sin diagnóstico Angular, incluso secuencialmente; no interpretar ese aborto como pruebas aprobadas. Reintentar cuando el entorno de build esté estable.

