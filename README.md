# Sportify

Sportify es una aplicación web móvil primero para organizar equipos, competiciones y partidos. Permite crear o encontrar equipos y competiciones, gestionar inscripciones, seguir calendarios y clasificaciones, y completar el flujo de reserva y resultado de cada partido.

> **Estado del proyecto:** la app usa Supabase para autenticación, Postgres, Storage y operaciones de negocio. FCM Web está conectado: migración 17 aplicada, secreto de cuenta de servicio configurado y `scheduled-tasks` desplegada con el emisor HTTP v1.

## Funcionalidades actuales

### Cuenta y perfil

- Portada pública con acceso a registro e inicio de sesión.
- Registro, inicio y cierre de sesión con Supabase Auth por correo/contraseña y Google OAuth; recuperación de contraseña por correo con enlace PKCE. Si el proyecto requiere confirmar el email, la app informa al usuario y permite iniciar sesión después.
- Perfil con nombre, email, teléfono, idioma, avatar, zona, deportes y nivel por deporte.
- Compañeros invitados sin cuenta, gestionados por el capitán de su equipo.
- Baja de cuenta en Supabase: valida capitanías activas, cierra membresías y participaciones, conserva resultados, anonimiza el perfil y elimina la identidad Auth.

### Equipos

- Crear, editar, buscar y consultar equipos de pádel o tenis.
- Indicar categoría masculina, femenina o mixta, nivel, centro de juego, imagen y disponibilidad semanal.
- Unirse mediante código de invitación o solicitar acceso; el capitán puede aceptar o rechazar solicitudes.
- Gestionar miembros invitados y transferir la capitanía.
- La zona del equipo se deriva del centro de juego. Los deportes activos, niveles y reglas están en `src/app/core/domain/constants.ts` y `src/app/services/team/team.service.ts`.

### Competiciones

- Crear ligas o torneos de eliminatorias, abiertos o privados.
- Buscar competiciones abiertas o acceder con código privado.
- Inscribir equipos, con aprobación opcional del organizador; validar deporte, categoría, nivel, zona, plazas, tamaño del equipo y conflictos de jugadores.
- Una competición mixta admite equipos mixtos, masculinos y femeninos. Las competiciones masculinas o femeninas requieren coincidencia de categoría.
- Iniciar, cancelar, reabrir y finalizar competiciones; ver clasificación, estadísticas, calendario y cuadro de eliminatorias.
- Las ligas pueden tener ida y vuelta y enlazarse como divisiones para ascensos, descensos y nuevas temporadas.

### Partidos

- Consultar los partidos de equipos en los que la persona tiene una membresía activa. La vista permite filtrar por estado y equipo.
- Según el modo de reserva, un equipo local o el organizador propone la pista; la otra parte puede aceptar o rechazar.
- Aplazar partidos dentro de las fechas disponibles, informar resultados, confirmarlos o disputarlos, y gestionar incomparecencias.
- El organizador puede intervenir en reservas, resultados y denuncias de incomparecencia.
- Los estados y acciones permitidas están centralizados en `src/app/core/logic/game-flow.ts` y `src/app/services/game/game.service.ts`.

### Inicio y avisos

- Dashboard con bienvenida, avisos y accesos a Inicio, Equipos, Competiciones, Partidos y Notificaciones.
- La portada del dashboard muestra deportes del perfil y, si aún no se han definido, los deportes de los equipos activos.
- Notificaciones dentro de la aplicación con lectura, borrado individual y borrado completo. Los registros se guardan en Supabase y los avisos push web se envían con FCM cuando el usuario los activa.
- Supabase Cron invoca cada cinco minutos una Edge Function protegida para iniciar competiciones, resolver transiciones vencidas, enviar recordatorios, avanzar torneos, expulsar equipos por incomparecencias y cerrar ligas.

## Reglas de dominio importantes

- Deportes implementados: pádel y tenis. Pádel usa niveles de 2,00 a 5,00 en incrementos de 0,25; tenis usa niveles enteros del 1 al 4.
- Disponibilidad de equipo: al menos tres días activos y dos horas disponibles por día activo.
- Para competir, un equipo necesita al menos dos miembros activos en pádel y uno en tenis.
- Una liga admite entre 2 y 32 equipos; un torneo entre 4 y 16 y se juega a partido único.
- Los resultados son al mejor de tres sets; el tercero puede ser un súper tie-break.
- La clasificación se calcula a partir de resultados cerrados y no se guarda como tabla independiente.
- Fechas de jornada: `YYYY-MM-DD`; horas de partido: hora local `YYYY-MM-DDTHH:mm`; auditoría: timestamps ISO UTC.

La referencia completa de reglas, estados y precauciones de implementación para agentes está en [`AGENTS.md`](AGENTS.md). Los contratos de datos están en [`src/app/models/app.interface.ts`](src/app/models/app.interface.ts) y [`src/app/core/data/repositories.ts`](src/app/core/data/repositories.ts).

## Stack y organización

- Angular 21, TypeScript estricto, componentes standalone y Angular Router.
- Bootstrap 5 y estilos propios; diseño móvil primero con adaptación a escritorio.
- Supabase Auth, Postgres con RLS, Storage y repositorios para todos los contratos de la app. Las reglas críticas se repiten en RPC/Edge Functions; no se confía en los guards del cliente.
- Firebase Web, el registro/renovación y baja de tokens, la cola outbox y el envío con FCM HTTP v1 están implementados y desplegados. Falta validar la entrega real en dispositivos con una cuenta usuaria.

Puntos principales del código:

| Ruta | Responsabilidad |
| --- | --- |
| `src/app/app.routes.ts` | Rutas lazy-loaded y guards |
| `src/app/models/app.interface.ts` | Tipos y modelo de dominio |
| `src/app/core/domain/constants.ts` | Deportes, etiquetas y valores por defecto |
| `src/app/core/logic/` | Reglas puras: calendario, estados, resultados, clasificación y elegibilidad |
| `src/app/services/` | Casos de uso de la aplicación |
| `src/app/core/data/repositories.ts` | Contratos de persistencia |
| `src/app/core/data/mock/` | Implementaciones mock y datos locales |
| `src/app/core/data/data.providers.ts` | Selección de proveedores de datos |
| `src/environments/app.environment.ts` | Entorno y selección `useMock` |

Las rutas funcionales son `/`, `/login`, `/register`, `/user-profile`, `/dashboard`, `/notifications`, `/sports-center`, `/team`, `/team/join`, `/team/:id`, `/team/:id/edit`, `/competition`, `/competition/join`, `/competition/:id`, `/competition/:id/edit`, `/classification/:id`, `/games` y `/game/:id`. `/dev` contiene herramientas de prueba solo para modo mock.

## Desarrollo local

Requisitos: Node.js compatible con Angular 21 y npm.

```bash
npm install
npm start
```

Comandos disponibles:

```bash
npm run build
npm test -- --watch=false --browsers=ChromeHeadless
npx tsc --noEmit -p tsconfig.app.json
npx ngc -p tsconfig.app.json --noEmit
```

La aplicación apunta al proyecto Supabase de desarrollo mediante la clave publishable (pública) de `src/environments/app.environment.ts`. No guardar ahí `service_role`, claves de FCM ni secretos. Los datos demo de `/dev` solo aplican al proveedor mock.

## Backend y trabajo restante

Supabase cubre Auth, Postgres, Storage, RLS, RPC, Edge Functions y tareas cron. La bandeja de notificaciones y la cola push se persisten ahí. Antes de dar el backend por cerrado hay que validar con cuentas reales OAuth, confirmación de email, permisos, ciclos de competición y recepción push.

Mantener `src/app/models/app.interface.ts` y las reglas de dominio como referencia de comportamiento, repositorios como frontera entre servicios y persistencia, y RLS/RPC como seguridad efectiva. Las claves secretas de Supabase y Firebase nunca deben estar en el bundle Angular.

La persistencia de notificaciones y la cola push están en Supabase. Los tokens se registran mediante RPC autenticadas; `scheduled-tasks` envía por FCM HTTP v1 y reintenta errores transitorios. La clave de cuenta de servicio solo vive como secreto de Edge Function y nunca debe entrar en Git ni en el bundle Angular.

## Verificación conocida

En la última revisión, `tsc --noEmit -p tsconfig.app.json`, `ngc -p tsconfig.app.json --noEmit` y `git diff --check` terminaron correctamente. `npm run build` sigue abortando con código 134 justo después de `Building...`, sin diagnóstico Angular. No he ejecutado Karma en esta pasada.
