# Guía técnica

## 1. Cómo está organizado el código

```
src/app/
  models/app.interface.ts      Modelo de dominio compartido (no implica que cada interfaz sea una tabla)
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

- La configuración está en `src/environments/app.environment.ts` (`useMock`, URL y anon key de Supabase). Los valores de proyecto se configurarán por entorno antes del despliegue; no guardar secretos de servidor en estos archivos ni en el bundle.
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

## 3. Pruebas y estado de verificación

```bash
npm test -- --watch=false --browsers=ChromeHeadless
```

No fijar aquí un total de pruebas: consultar los archivos `*.spec.ts`. En la revisión del 1 de enero de 2027, `tsc` y `ngc` pasaron; build y Karma abortaron en esbuild con código 134 y sin diagnóstico Angular. Por tanto no se afirma que la suite esté pasando. Revisar `README.md` para el estado más reciente.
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

## 4. Backend objetivo: Supabase + Firebase Cloud Messaging

La implementación aún no existe. Esta sección define criterios de diseño, no es una migración lista para ejecutar. La fuente de verdad debe ser el comportamiento actual del código y los contratos de `src/app/core/data/repositories.ts`; no importar el SQL antiguo del README.

### 4.1 Módulos de datos

Modelo relacional inicial que se debe detallar antes de escribir migraciones:

- `profiles`: perfil de usuario y compañeros invitados. Campos de dominio: nombre, email, teléfono, idioma, avatar, zona, datos opcionales, preferencia push y gestión de invitado. Usar `auth_user_id uuid null unique references auth.users`; un invitado no tiene fila en `auth.users`. `managed_by` identifica al capitán que administra el perfil invitado.
- `profile_sports`: clave compuesta `(profile_id, sport)` y nivel del perfil por deporte (actualmente pádel y tenis).
- `sport_centers`: nombre, dirección, población, zona, teléfono, web, Maps, autor y fecha.
- `teams`: nombre, deporte, categoría, nivel, zona derivada del centro, centro local, imagen, capitán, código de invitación, disponibilidad semanal, estado y auditoría.
- `team_members`: clave `(team_id, player_id)`, rol capitán/jugador, estado pendiente/activo/rechazado/salido y fecha. El rol capitán debe corresponder al `captain_id` del equipo.
- `competitions`: organizador, deporte/tipo/categoría/nivel/margen/zona, acceso y código privado, aprobación, reservas, plazas, calendario, sede, fechas, puntuación, divisiones, temporada, estado y flags.
- `competition_entries`: competición, equipo, solicitante, estado de inscripción y auditoría. Impedir duplicados activos y más de un equipo por jugador en la misma competición.
- `games`: competición, jornada/ronda/slot/ida-vuelta, semana actual y original, local, visitante y estado. Reserva, resultado, incomparecencia, aplazamientos e historial/flags pueden empezar como `jsonb`, con restricciones e índices para campos de consulta frecuente.
- `notifications`: bandeja persistente de Sportify, destinatario, tipo, texto, enlace, lectura, marca de push y fecha; siempre separada del transporte push.
- `push_devices`: tokens FCM por instalación/dispositivo, vinculados a un perfil y revocables. No reutilizar el diseño de `push_subscriptions` VAPID.

Relaciones centrales: equipo → centro y capitán; equipo ↔ perfil mediante membresías; competición → organizador y centro; competición ↔ equipo mediante inscripciones; partido → competición y dos equipos; notificación/token → perfil. La clasificación se deriva de resultados cerrados; no crear una tabla persistida sin requisito nuevo.

### Matriz de lectura y permisos a convertir en RLS/RPC

| Recurso | Lectura prevista | Escritura prevista |
|---|---|---|
| Perfil / deportes | Propietario; datos mínimos de miembros del mismo equipo y participantes del mismo partido | Propietario en sus campos; capitán solo para invitados gestionados |
| Centros | Usuarios autenticados | Usuarios autenticados crean; política de moderación futura |
| Equipos | Miembros activos para ficha completa; vista limitada para búsqueda autenticada | Capitán edita; flujos de unión/capitanía mediante operaciones validadas |
| Membresías | Miembros activos del equipo y capitán | RPC de solicitud, aceptación/rechazo, salida, invitación y transferencia |
| Competiciones | Abiertas para usuarios autenticados; privadas para organizador/participantes o consulta por código sin enumeración | Organizador y RPC de unión/inscripción |
| Inscripciones | Organizador, capitán inscrito y miembros autorizados | RPC de inscripción, aprobación, baja y expulsión |
| Partidos | Participantes de ambos equipos y organizador | RPC que valida estado, rol, plazo y transición |
| Notificaciones | Solo destinatario | Servidor crea; destinatario marca/borra las propias |
| Tokens FCM | Solo propietario del token | Cliente autenticado registra/actualiza/elimina el propio; servidor envía |

Dar acceso a datos compartidos mediante vistas o RPC con campos explícitos; no exponer emails, teléfonos, códigos de invitación ni tokens en búsquedas genéricas. RLS debe probarse con identidad real y con intentos negativos.

La clasificación se deriva de resultados cerrados; no crear una tabla persistida sin un requisito nuevo. Elegir columnas frente a `jsonb` según consultas, restricciones y concurrencia; conservar valores de enums y fechas del dominio o definir un mapeo explícito.

### 4.2 Qué debe ser atómico o ejecutarse en servidor

- Crear equipo + membresía capitán; transferir capitanía; cerrar membresías y gestionar invitados al borrar cuenta.
- Inscribir equipo con todas las comprobaciones y reservar plazas bajo concurrencia.
- Iniciar competición y generar calendario/cuadro; avanzar torneo; cancelar/reabrir; crear temporadas y ascensos/descensos.
- Cambios de estado de partido: reservas, aplazamientos, resultados, disputas e incomparecencias. El servidor debe comprobar identidad, rol, estado y límites; no confiar solo en Angular.
- Crear notificaciones para otros usuarios dentro de la misma transacción de dominio cuando sea posible.
- Procesar vencimientos con cron y operaciones idempotentes. El scheduler en el navegador solo es mock.

Usar RPC/Postgres para transiciones de varias escrituras y restricciones críticas. Usar repositorios con RLS para consultas y CRUD sencillos. Mantener el cliente Supabase dentro de `core/data` y los componentes hablando con servicios.

### 4.3 Seguridad

- Habilitar RLS y conceder privilegios mínimos en todas las tablas expuestas. Probar accesos permitidos y denegados para `anon` y `authenticated`.
- Perfil, notificaciones y tokens FCM solo son visibles/administrables por su propietario. El teléfono requiere una vista/consulta controlada para participantes y organizadores autorizados.
- Las búsquedas de equipos y competiciones deben devolver solo los campos públicos necesarios. Competiciones privadas no se enumeran; el código se verifica con una función que no filtre si el código existe.
- Escribir reglas para membresía activa, capitán y organizador en la base de datos/RPC; los guards Angular son UX, no seguridad.
- La clave publishable puede estar en el cliente con RLS correcta. Nunca incluir `service_role`, secretos de FCM ni credenciales de cuenta de servicio en Angular o Git.
- Crear pruebas SQL de RLS y constraints con el CLI antes de hacer deploy.

### 4.4 Autenticación y archivos

`SupabaseService` está preparado para PKCE, pero no existen repositorios Supabase. Configurar URLs de retorno de OAuth/Email para los orígenes local y producción reales. Definir confirmación de email y Google OAuth antes de conectar el registro: el mock entrega sesión inmediatamente; Supabase puede requerir confirmación. Guardar avatares en Supabase Storage con políticas propias, validar tamaño y tipo en cliente y servidor.

### 4.5 FCM Web

- Firebase se usa para transporte push; Supabase conserva notificaciones, preferencias y asociación perfil-dispositivo.
- El cliente Angular inicializa Firebase Web, solicita permiso en contexto HTTPS, obtiene/renueva el token con VAPID de Firebase y lo registra mediante un repositorio protegido. El usuario puede revocar y cerrar sesión debe desvincular el dispositivo según la política definida.
- El service worker de FCM debe convivir con el service worker PWA de Angular; comprobar actualización, mensajes en foreground/background, navegación al tocar el aviso y soporte de navegadores antes de darlo por terminado.
- El envío se ejecuta en servidor con FCM HTTP v1. Preferencia inicial: Edge Function autenticada que drena eventos pendientes/outbox y usa secretos de servicio guardados en Supabase; nunca enviar desde el cliente ni hacer una petición FCM sin autenticar.
- Hacer el envío reintentable, eliminar tokens inválidos y evitar duplicar pushes usando un idempotency/event key. El éxito de FCM no sustituye la notificación persistida en Supabase.

### 4.6 Orden de implementación

1. Alinear esta guía y la funcionalidad con el frontend actual; documentar entidades, estados, restricciones y matriz de acceso.
2. Inicializar Supabase CLI/local y crear migraciones reproducibles y seed de desarrollo.
3. Implementar esquema, índices, constraints, RPC iniciales y pruebas SQL de RLS.
4. Conectar Supabase Auth y perfil; resolver confirmación de email y callback de Google.
5. Implementar repositorios Supabase contrato por contrato y migrar recorridos verticales: perfil, equipo, inscripción, partido.
6. Añadir FCM Web, almacenamiento de tokens, Edge Function de envío y pruebas en HTTPS.
7. Mover scheduler al servidor, probar carreras/idempotencia y desplegar primero a un proyecto de staging; producción solo después de validar backups y RLS.

## 5. PWA

- `ngsw-config.json` + `manifest.webmanifest` + iconos en `assets/icons/pwa/`.
- `InstallService` detecta plataforma, si la app ya está instalada y el evento `beforeinstallprompt`; `InstallGuideComponent` muestra la guía de instalación (ilustraciones SVG en `assets/images/install/`).
- `UpdateService` + `UpdateBannerComponent` avisan de versiones nuevas (`SwUpdate`); en desarrollo el service worker está desactivado.
