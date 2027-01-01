# Sportify

Sportify es una aplicación web móvil primero para organizar equipos, competiciones y partidos. Permite crear o encontrar equipos y competiciones, gestionar inscripciones, seguir calendarios y clasificaciones, y completar el flujo de reserva y resultado de cada partido.

> **Estado del proyecto:** el frontend funciona actualmente con repositorios mock y datos de demostración guardados en `localStorage`. Supabase todavía no está conectado. Firebase Cloud Messaging tampoco está integrado; las notificaciones push actuales son locales del navegador.

## Funcionalidades actuales

### Cuenta y perfil

- Portada pública con acceso a registro e inicio de sesión.
- Registro, inicio y cierre de sesión en modo mock; inicio con Google está declarado en el contrato de datos, pero no tiene proveedor Supabase implementado.
- Perfil con nombre, email, teléfono, idioma, avatar, zona, deportes y nivel por deporte.
- Compañeros invitados sin cuenta, gestionados por el capitán de su equipo.
- Borrado de cuenta en el mock: elimina el perfil y las credenciales locales, quita sus notificaciones y cierra sus membresías.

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
- Notificaciones dentro de la aplicación con lectura, borrado individual y borrado completo.
- El scheduler mock revisa cada 30 segundos inicios de competiciones, vencimientos y recordatorios mientras hay una sesión abierta.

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
- Persistencia mock en `localStorage`.
- `@supabase/supabase-js` ya figura como dependencia, pero no hay repositorios Supabase conectados.
- Firebase/FCM no está instalado ni configurado.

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

La aplicación se sirve en modo mock por defecto. No cambies `useMock` a `false` todavía: `provideData()` lanza un error intencionado hasta que existan implementaciones Supabase para los contratos actuales.

## Backend planeado

El objetivo acordado es Supabase para Auth, Postgres, Storage y lógica de servidor, y Firebase Cloud Messaging para notificaciones push. Ninguna de esas integraciones está terminada.

Antes de crear migraciones, usar el modelo TypeScript y las reglas de dominio como fuente de verdad; este README describe el frontend y no es una especificación SQL. Mantener repositorios como frontera entre servicios y persistencia, aplicar RLS a los datos accesibles desde cliente y trasladar las operaciones de varios pasos a transacciones o funciones RPC. Las claves secretas de Supabase y Firebase nunca deben estar en el bundle Angular.

La persistencia de notificaciones de la app debe seguir en Supabase; FCM sería el transporte push. Los tokens de dispositivo necesitarán ciclo de registro/rotación/borrado y el envío deberá salir de un entorno confiable. Los procesos hoy ejecutados por `SchedulerService` deberán moverse a tareas de servidor, con transiciones idempotentes.

## Verificación conocida

En la revisión de frontend del 1 de enero de 2027, TypeScript, compilación Angular de plantillas (`ngc`) y `git diff --check` finalizaron correctamente. `npm run build` y Karma abortaron dentro de esbuild con código 134 y sin diagnóstico Angular, incluso al ejecutarse por separado; por eso no se registran como verificaciones aprobadas. Conviene volver a ejecutarlos en un entorno estable.
