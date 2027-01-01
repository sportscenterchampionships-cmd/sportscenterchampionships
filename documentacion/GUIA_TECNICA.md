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
      data.providers.ts        Elige la implementación mock o Supabase
      clock.ts                 Reloj de la app (en mock permite "viajar en el tiempo")
      mock/                    Implementación simulada + datos de demostración
    guards/auth.guard.ts       authGuard, profileGuard, guestGuard, mockOnlyGuard
  services/                    Casos de uso (validan, aplican la lógica y avisan): auth, team, competition, game,
                               notification, push, invite, scheduler, dashboard, sports-center, install, update
  pages/ y components/         Pantallas y componentes (solo hablan con los servicios)
```

Principio: **los componentes nunca tocan datos directamente**; hablan con los servicios, y estos con los repositorios. El entorno activo ya usa Supabase; `/dev` y sus demos requieren modo mock.

## 2. Datos simulados

- La configuración está en `src/environments/app.environment.ts` (`useMock`, URL y clave publishable pública de Supabase). No guardar secretos de servidor en estos archivos ni en el bundle.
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

## 4. Backend actual: Supabase

La app conecta con Supabase mediante la clave publishable pública de `src/environments/app.environment.ts` (`useMock: false`). No guardar secretos en ese archivo. El proyecto remoto está en `xnhkyqflvfqjbmcbzzct`, región EU.

### 4.1 Persistencia y despliegue

- Migraciones `supabase/migrations/20270101000000_...sql` a `...00017_...sql` definen el esquema, constraints, RLS, RPC y Storage. El esquema actual incluye perfiles, detalles/deportes, centros, equipos/miembros/disponibilidad/secretos, competiciones/secretos/inscripciones, partidos, notificaciones, dispositivos/outbox push y bloqueo del scheduler.
- `src/app/core/data/database.types.ts` se genera desde el esquema remoto con `supabase gen types`; volver a generarlo después de migrar.
- `provideData()` mapea Auth, perfiles, centros, equipos, competiciones, partidos y notificaciones a repositorios Supabase. Los servicios siguen siendo la API usada por la UI.
- Edge Functions autenticadas: `team-commands`, `competition-commands`, `game-commands`, `notification-commands`, `delete-account`. `scheduled-tasks` no valida JWT de Supabase porque valida su propio header `x-scheduler-secret`; este secreto vive en Supabase Functions Secrets y Vault.
- `pg_cron` llama a `scheduled-tasks` cada cinco minutos. Un lease en Postgres evita ejecuciones simultáneas. El job inicia competiciones vencidas, genera calendarios/cuadros, resuelve reservas/resultados/incomparecencias vencidas, notifica, avanza torneos, expulsa equipos que alcanzan el límite y cierra ligas.
- Firebase Messaging se integra con este backend: la bandeja y outbox se persisten en Supabase; el envío FCM HTTP v1 se ejecuta en `scheduled-tasks`.

### 4.2 Matriz de lectura y permisos implementada

| Recurso | Lectura prevista | Escritura prevista |
|---|---|---|
| Perfil / deportes | Propietario; datos mínimos de miembros del mismo equipo y participantes del mismo partido | Propietario en sus campos; capitán solo para invitados gestionados |
| Centros | Usuarios autenticados | Usuarios autenticados crean; política de moderación futura |
| Equipos | Miembros activos para ficha completa; tarjetas públicas de campos limitados solo de equipos activos | Capitán edita; flujos de unión/capitanía mediante operaciones validadas |
| Membresías | Miembros activos del equipo y capitán | RPC de solicitud, aceptación/rechazo, salida, invitación y transferencia |
| Competiciones | Abiertas para usuarios autenticados; privadas para organizador/participantes o consulta por código sin enumeración | Organizador y RPC de unión/inscripción |
| Inscripciones | Organizador, capitán inscrito y miembros autorizados | RPC de inscripción, aprobación, baja y expulsión |
| Partidos | Participantes de ambos equipos y organizador | RPC que valida estado, rol, plazo y transición |
| Notificaciones | Solo destinatario | Servidor crea; destinatario marca/borra las propias |
| Tokens FCM | Solo propietario del token | Cliente autenticado registra/actualiza/elimina el propio; servidor envía |

Las tarjetas públicas de equipo no muestran miembros ni su identidad; búsqueda y solicitud de unión usan RPC. Las competiciones privadas se consultan por código y dan la ficha completa aprobada por producto. El código de acceso no se expone en lecturas genéricas.

La clasificación se deriva de resultados cerrados; no crear una tabla persistida sin un requisito nuevo. Elegir columnas frente a `jsonb` según consultas, restricciones y concurrencia; conservar valores de enums y fechas del dominio o definir un mapeo explícito.

### 4.3 Operaciones de servidor

- Crear equipo + membresía de capitán, transferir capitanía, invitaciones y solicitudes.
- Inscribir, resolver o retirar equipos con comprobación de elegibilidad y capacidad.
- Inicio, calendario/cuadro, ciclo de estado, siguiente temporada, expulsión y baja de cuenta.
- Estados de partido validados por identidad, rol, secuencia y límite de fecha.
- Notificaciones a terceros mediante Edge Function con validación de ámbito.
- Tareas vencidas en cron. El scheduler del navegador se usa solo en mock.

Usar RPC/Postgres para transiciones de varias escrituras y restricciones críticas. Usar repositorios con RLS para consultas y CRUD sencillos. Mantener el cliente Supabase dentro de `core/data` y los componentes hablando con servicios.

### 4.4 Seguridad

- Habilitar RLS y conceder privilegios mínimos en todas las tablas expuestas. Probar accesos permitidos y denegados para `anon` y `authenticated`.
- Perfil, notificaciones y tokens FCM solo son visibles/administrables por su propietario. El teléfono requiere una vista/consulta controlada para participantes y organizadores autorizados.
- Las búsquedas de equipos y competiciones deben devolver solo los campos públicos necesarios. Competiciones privadas no se enumeran; el código se verifica con una función que no filtre si el código existe.
- Escribir reglas para membresía activa, capitán y organizador en la base de datos/RPC; los guards Angular son UX, no seguridad.
- La clave publishable puede estar en el cliente con RLS correcta. Nunca incluir `service_role`, secretos de FCM ni credenciales de cuenta de servicio en Angular o Git.
- Queda validar los permisos con cuentas reales y recorridos permitidos/denegados; un typecheck no prueba RLS.

### 4.5 Autenticación y archivos

Supabase Auth por contraseña y Google usa `provideData()`. La recuperación usa `resetPasswordForEmail()` y PKCE; el retorno va a `/#/reset-password`, donde la sesión de recuperación permite `updateUser({ password })`. El dominio actual debe estar en Auth → URL Configuration → Redirect URLs. El registro informa cuando se requiere confirmar el email. El trigger crea el perfil inicial. El bucket `avatars` limita tamaño y restringe las rutas al usuario propietario.

### 4.6 Firebase Cloud Messaging

- Firebase se usa para transporte push; Supabase conserva notificaciones, preferencias y asociación perfil-dispositivo.
- El cliente Angular inicializa Firebase Web, solicita permiso en contexto seguro, obtiene/renueva el token con VAPID y lo registra con `register_push_device`. `unregister_push_device` elimina el token del dispositivo cuando se desactivan los avisos.
- El service worker FCM se registra en un ámbito separado del worker PWA de Angular. Los mensajes foreground muestran la notificación desde el cliente; los mensajes background se muestran desde `firebase-messaging-sw.js` y abren la ruta de la notificación.
- El trigger `notifications_enqueue_push` crea una fila outbox solo cuando el aviso lleva `push = true`, el perfil tiene `push_enabled` y existe un dispositivo activo. El cliente no puede leer ni escribir la cola.
- `scheduled-tasks` consume la cola con cuenta de servicio FCM HTTP v1, marca entregas, reintenta fallos transitorios con backoff y desactiva tokens que FCM marca como inválidos. La cuenta de servicio está en el secreto `FIREBASE_SERVICE_ACCOUNT_B64`; nunca incluirla en Angular ni Git.
- Migración 17, secreto y despliegue de la Edge Function están aplicados en el proyecto remoto. Falta validar la entrega real en dispositivos, incluyendo segundo plano e iOS instalado.

### 4.7 Orden restante

1. Validar manualmente con cuentas reales Auth/Google, RLS, carga de perfil y cada recorrido de dominio.
2. Revisar logs/resultado del cron, carreras/idempotencia y límites de cuotas del plan gratuito.
3. Validar FCM Web en dispositivos reales: permiso, registro, recepción foreground/background, apertura de enlaces y baja del dispositivo.

## 5. PWA

- `ngsw-config.json` + `manifest.webmanifest` + iconos en `assets/icons/pwa/`.
- `InstallService` detecta plataforma, si la app ya está instalada y el evento `beforeinstallprompt`; `InstallGuideComponent` muestra la guía de instalación (ilustraciones SVG en `assets/images/install/`).
- `UpdateService` + `UpdateBannerComponent` avisan de versiones nuevas (`SwUpdate`); en desarrollo el service worker está desactivado.
