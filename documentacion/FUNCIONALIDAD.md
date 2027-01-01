# Sports Championships · Funcionalidad paso a paso

Documento de referencia de la funcionalidad del frontend. La implementación está en `src/app/core/logic`, `src/app/services` y los componentes; ante una discrepancia, hay que comprobar esos archivos y actualizar este documento.

> **Estado:** la app está conectada a Supabase (`environment.useMock = false`) para Auth, datos, Storage, operaciones de dominio y tareas periódicas. Las notificaciones in-app se persisten en Supabase. FCM Web registra dispositivos y envía push mediante `scheduled-tasks`; falta validar la recepción en dispositivos reales. Ver `GUIA_TECNICA.md`.
> El apartado 17 enumera lo pendiente de implementar y de validar manualmente.

---

## 1. Conceptos

| Concepto | Qué es |
|---|---|
| **Jugador / usuario** | Persona con cuenta. Tiene un perfil (nombre, zona, deportes y nivel...). |
| **Compañero sin cuenta** | Jugador que juega con un equipo pero **no está dado de alta en la app**: lo añade el capitán con datos mínimos (nombre y, opcionalmente, teléfono). No entra en la app ni recibe avisos. |
| **Equipo** | Grupo de jugadores de un deporte, categoría (mixto/masculino/femenino), nivel y zona. En **pádel** necesita **2 jugadores activos o más** (cuentan también los compañeros sin cuenta); en **tenis, 1 o más**. Siempre se inscribe en las competiciones **el equipo**, no el jugador. |
| **Capitán** | Jugador **con cuenta** que creó el equipo (o al que se cedió la capitanía). Gestiona el equipo, acepta solicitudes, añade compañeros sin cuenta e inscribe al equipo en competiciones. |
| **Centro deportivo** | Club o instalación. Cada equipo tiene uno por defecto donde juega **de local**. Lo puede dar de alta cualquier jugador y lo puede usar cualquiera. |
| **Competición** | Una **liga** (todos contra todos) o un **torneo** (eliminatorias de partido único). |
| **Divisiones** | Ligas enlazadas (Primera, Segunda, Tercera...) entre las que se **asciende y desciende** al acabar la temporada. |
| **Temporada** | Cada edición de una liga. Al cerrar una temporada de divisiones se crea la siguiente (T2, T3...). |
| **Organizador** | Quien crea la competición. Edita, aprueba inscripciones, resuelve disputas, la cancela y, si así se configuró, **reserva las pistas**. Sus datos de contacto los ven los participantes. |
| **Jornada / ronda** | Cada semana (lunes a domingo) en la que cada equipo juega como mucho un partido. En un torneo, cada ronda (octavos, cuartos, semifinales, final) ocupa una semana. |
| **Partido** | Encuentro entre dos equipos en una jornada. Tiene un equipo **local** y otro **visitante**. |
| **Reserva** | Datos de la pista (club, pista, día y hora) que reserva el **local** o el **organizador**, según la competición, y que se registran en la app. |
| **Fechas sin juego** | Periodos (Navidad, agosto...) en los que la competición no se disputa. |
| **Aplazamiento** | Mover un partido a otra semana (lesión, falta de coincidencia de horarios), con un límite de un mes. |
| **Notificación** | Aviso guardado en la bandeja de la app en Supabase; si el usuario activó push, se envía al dispositivo mediante FCM. |

---

## 2. Reglas y valores por defecto

Todas están en un único sitio (`src/app/core/domain/constants.ts`, objeto `RULES`) y se pueden cambiar sin tocar nada más.

| Regla | Valor |
|---|---|
| Niveles de **pádel** | De **2,00 a 5,00** en pasos de **0,25** (13 niveles) |
| Niveles de **tenis** | 1 Principiante · 2 Intermedio · 3 Avanzado · 4 Competición |
| **Margen de nivel** al apuntarse | **Configurable por competición**. Pádel: ± 0,50 por defecto (opciones: exacto, ± 0,25, ± 0,50, ± 0,75, ± 1,00). Tenis: exacto por defecto (opción ± 1 nivel) |
| Puntos por defecto de una liga | **Victoria 3 · Empate 0 · Derrota 1** (la victoria debe dar al menos tantos puntos como las demás) |
| Disponibilidad mínima de un equipo | **3 días** y **2 horas** como mínimo cada uno de esos días |
| Torneo | **4 a 16 equipos**, partido único |
| Periodos sin juego | Hasta 10 por competición |
| Aviso de cada partido | **7 días** antes de que empiece su semana |
| Recordatorio de reserva | **3 días** antes de que empiece la semana (al local, o al organizador si reserva él) |
| Reserva sin respuesta del rival | Se da por **aceptada a las 48 h** |
| Resultado sin respuesta del rival | Se da por **confirmado a las 48 h** |
| Incomparecencia denunciada sin respuesta del organizador | Se **confirma a las 72 h** |
| Recordatorio del día anterior | **24 h** antes de la hora de la reserva |
| Recordatorio de introducir el resultado | **2 h** después del inicio del partido |
| Espera antes de poder denunciar una incomparecencia | **15 min** después de la hora de la reserva |
| **Aplazar un partido** | Hasta **30 días** después de su semana original. Si no se juega a tiempo, **pierde el equipo que aplazó** |
| **Expulsión por incomparecencias** | **2 seguidas** o **3 en total** en una liga |
| Margen tras acabar la semana de la jornada antes de avisar al organizador | **7 días** |
| Solape mínimo entre disponibilidades para sugerir hueco | **90 min** |
| Formato de los partidos | **Mejor de 3 sets** (el 3.º puede ser súper tie-break a 10) |
| Derrota por incomparecencia | **6-0 6-0** para el rival |
| Mínimo de jugadores para inscribir un equipo | Pádel **2** · Tenis **1** (cuentan los compañeros sin cuenta) |
| Primera jornada | Lunes igual o posterior a **inicio + 7 días** (y que no sea una semana sin juego) |
| Zonas | Valencia · Paterna y alrededores |

---

## 3. Roles y permisos

| Acción | Jugador | Capitán | Organizador |
|---|:-:|:-:|:-:|
| Registrarse, editar su perfil, borrar su cuenta | ✔ | ✔ | ✔ |
| Crear equipos y competiciones | ✔ | ✔ | ✔ |
| Dar de alta un centro deportivo | ✔ | ✔ | ✔ |
| Solicitar unirse a un equipo / entrar con código | ✔ | ✔ | ✔ |
| Ver la ficha de un equipo | solo si es miembro activo | ✔ | – |
| Editar el equipo, aceptar solicitudes, ceder capitanía, nuevo código | ✘ | ✔ | – |
| Añadir o quitar compañeros sin cuenta | ✘ | ✔ | – |
| Inscribir / dar de baja al equipo en una competición | ✘ | ✔ | – |
| Informar la reserva (equipo **local**, si reservan los equipos) | ✔ | ✔ | – |
| Aceptar o rechazar la reserva (equipo **visitante**) | ✔ | ✔ | – |
| Informar el resultado (**cualquiera de los dos** equipos) | ✔ | ✔ | – |
| Confirmar o discutir el resultado (el equipo que **no** lo informó) | ✔ | ✔ | – |
| Denunciar que el rival no se presentó | ✔ | ✔ | – |
| **Aplazar un partido** | ✔ (los de su equipo) | ✔ | ✔ (cualquiera de su competición) |
| Reservar pista (si reserva el organizador) | ✘ | ✘ | ✔ |
| Editar la competición, aprobar/rechazar inscripciones, retirar equipos, iniciar, cancelar y reabrir | ✘ | ✘ | ✔ |
| Fijar o corregir cualquier resultado, resolver disputas e incomparecencias | ✘ | ✘ | ✔ |
| Crear la nueva temporada de unas divisiones | ✘ | ✘ | ✔ (si organiza todas) |

Un mismo usuario puede ser jugador de varios equipos, capitán de alguno y organizador de varias competiciones.
Los permisos se comprueban **siempre en los servicios** (no solo ocultando botones).

---

## 4. Acceso y cuenta

### 4.1 Registro (`/register`)
1. El usuario escribe **nombre, email y contraseña** (dos veces).
2. Validaciones: nombre de 2 letras o más; email válido; contraseña de 6 o más; las dos contraseñas iguales; email no usado.
3. Se crea la cuenta, se guarda el perfil con el nombre y se le lleva a **completar el perfil** (`/user-profile?onboarding=1`).
4. También puede registrarse con **Google** mediante Supabase Auth. En modo mock se usa una cuenta de demostración.
5. El registro está **abierto a cualquiera**; la **invitación** (4.3) es solo un atajo.

### 4.2 Entrar (`/login`)
1. Email y contraseña, o **Continuar con Google**. Desde el formulario también se puede elegir «¿Olvidaste tu contraseña?».
2. Si los datos son incorrectos se muestra «Email o contraseña incorrectos».
3. Al entrar:
   - si el perfil no tiene nombre → completar perfil;
   - si hay una **invitación pendiente** → se aplica (4.3);
   - si había una página protegida de destino → se vuelve a ella;
   - en otro caso → **panel** (`/dashboard`).
4. En modo mock, la pantalla muestra atajos con usuarios de demostración (contraseña `demo1234`).
5. Un usuario ya conectado que abre `/login` o `/register` es enviado al panel.

### 4.3 Invitaciones
- Un **equipo** tiene un **código de 6 cifras** y un enlace: `…/#/login?invite=team-123456`.
- Una **competición privada** tiene su código y enlace: `…/#/login?invite=comp-123456`.
- El enlace funciona desde **cualquier pantalla**: la app guarda el código (aunque el login con Google recargue la página) y, tras registrarse o entrar:
  - **Equipo:** el jugador entra **directamente** como miembro activo (sin solicitud) y se avisa al equipo.
  - **Competición:** se abre la competición con el código ya escrito para que el capitán elija qué equipo apunta.
- Si el código no es válido, se muestra un mensaje y no ocurre nada más.

### 4.4 Perfil (`/user-profile`)
Campos: foto, nombre (obligatorio), email (solo lectura), teléfono (opcional), idioma, fecha de nacimiento, sexo, posición preferida (pádel), población, **zona**, deportes que practica y **nivel** en cada uno (cada deporte con su escala: pádel de 2,00 a 5,00; tenis por categorías), y **avisos en el móvil**.
- El teléfono solo lo ven los jugadores con los que se tiene un partido y los organizadores de sus competiciones.
- La foto tiene límite de tamaño de 600 KB en modo mock y 3 MB en Supabase Storage.
- Activar los avisos en el móvil pide **permiso al navegador**; si lo deniega, se explica cómo activarlo. Junto al interruptor hay una guía plegable «¿Cómo instalo la app para recibir avisos?» (ver apartado 15).
- En el alta (`?onboarding=1`) hay un botón «Saltar por ahora».

### 4.5 Cerrar sesión y borrar cuenta
- **Cerrar sesión** (perfil o cabecera).
- **Borrar mi cuenta** (con confirmación): elimina el perfil y las credenciales, saca al usuario de sus equipos y borra sus notificaciones.

### 4.6 Protección de pantallas
- Sin sesión, cualquier pantalla interna lleva a `/login` y recuerda a dónde se iba.
- Sin nombre en el perfil, se redirige al alta de perfil.
- `/dev` (herramientas de prueba) solo existe con datos simulados.

### 4.7 Recuperar contraseña
1. En `/login`, el usuario abre **¿Olvidaste tu contraseña?** e introduce su email.
2. La app muestra una respuesta genérica y Supabase envía el enlace si la cuenta existe.
3. El enlace vuelve a `/#/reset-password`; ahí se valida la sesión PKCE, se pide una contraseña nueva (mínimo 6 caracteres) y se confirma.
4. El dominio de la app debe estar incluido en **Supabase → Authentication → URL Configuration → Redirect URLs**.

---

## 5. Panel del usuario (`/dashboard`)

De arriba abajo:
1. **Cabecera:** tarjeta con efecto cristal sobre la imagen, con margen lateral amplio: foto del jugador (lleva al perfil), «Hola, *nombre*» y, a la derecha, el botón **«Avisos»** (sin icono de campana): con el contador en rojo y fondo blanco cuando hay avisos sin leer.
2. **Inicio:** bienvenida visual, deportes del usuario y avisos/acciones pendientes.
   - Aceptar una reserva del rival.
   - Confirmar un resultado informado por el rival.
   - Reservar pista (solo cuando el partido ya está anunciado, es decir, a 7 días o menos, y si reservan los equipos).
   - Introducir el resultado de un partido ya jugado.
   - (Capitán) solicitudes de jugadores para unirse a su equipo.
   - (Organizador) solicitudes de inscripción pendientes, resultados en disputa, incomparecencias por confirmar y, si reserva él, **partidos anunciados sin pista**.
   - Si no hay nada, muestra «Todo al día ✅».
3. **Mis equipos:** sección independiente desde la navegación del dashboard; tarjetas y accesos de crear/unirse se muestran en una fila sobre el listado.
4. **Mis competiciones:** sección independiente desde la navegación; tarjetas y accesos de crear/unirse se muestran en una fila sobre el listado.
5. **Partidos:** sección independiente con partidos propios y filtros por estado y equipo.

La navegación principal del dashboard se adapta a móvil (barra inferior) y a escritorio (navegación lateral). Los apartados de equipos, competiciones y partidos se abren por separado; Inicio conserva bienvenida y avisos. Notificaciones tiene su propia sección.

---

## 6. Centros deportivos (`/sports-center`)

1. Cualquier jugador puede dar de alta un centro: **nombre, población y zona** (obligatorios), dirección, teléfono, web (debe empezar por http/https) y enlace de Google Maps (si no se pone, se genera una búsqueda).
2. La app **evita duplicados** (mismo nombre y población).
3. Al guardar, el centro lo ven y pueden usar todos los jugadores.
4. Si se llega desde el formulario de un **equipo o competición**, lo ya escrito **se conserva** y al guardar se vuelve al formulario con el centro seleccionado.
5. En los selectores se puede **buscar por nombre o dirección** y **filtrar por zona**.

---

## 7. Equipos

### 7.1 Crear un equipo (`/team`)
Datos obligatorios: **nombre** (2 letras o más), **deporte** (pádel o tenis), **categoría**, **nivel** (con la escala del deporte elegido), **centro de juego** (donde juega de local) y **disponibilidad**.
1. La **zona del equipo** se toma de la zona de su centro.
2. El **nivel** es un desplegable con los valores válidos del deporte (pádel: 2,00 a 5,00 en pasos de 0,25; tenis: principiante, intermedio, avanzado, competición). Si se cambia de deporte, se reinicia el nivel.
3. La **disponibilidad** se define por día de la semana con una franja de mañana y otra de tarde. Por defecto: todas las tardes de 18:30 a 23:00. Se valida:
   - cada franja con inicio y fin, y el fin posterior al inicio;
   - **al menos 3 días** activados;
   - **al menos 2 horas** (sumando mañana y tarde) en **cada** día activado (si no, hay que desactivar el día o ampliar la franja).
4. Se puede subir una imagen (opcional).
5. Quien crea el equipo es el **capitán** y primer jugador activo.
6. Se genera un **código de invitación de 6 cifras**.
7. Al guardar se abre la ficha del equipo.

### 7.2 Ficha del equipo (`/team/:id`)
Solo la ven los **jugadores activos**. Muestra jugadores (los compañeros sin cuenta llevan la etiqueta «Sin cuenta»), centro, disponibilidad y competiciones en las que está inscrito. Si el usuario solo tiene solicitud pendiente, la app responde «No tienes acceso».
**Acciones del capitán:** editar equipo, aceptar/rechazar solicitudes, **añadir/quitar compañeros sin cuenta**, compartir enlace o copiar el código, generar un código nuevo (el anterior deja de valer) y ceder la capitanía.
**Acción de cualquier jugador:** salir del equipo.

### 7.3 Editar un equipo
Solo el capitán. Mientras el equipo esté inscrito en una competición **sin empezar o en curso** no se pueden cambiar **deporte, categoría, nivel ni la zona del centro** (se puede cambiar nombre, imagen, disponibilidad y el centro dentro de la misma zona).

### 7.4 Unirse a un equipo (`/team/join`) — dos caminos
- **Con código o enlace:** entra **directamente**. Se avisa a los jugadores del equipo («Nuevo compañero»).
- **Buscando:** filtros por nombre, deporte, categoría, nivel (el filtro de nivel aparece al elegir deporte, porque cada deporte tiene su escala) y centro. El jugador pulsa **Solicitar unirme**:
  1. Se crea una solicitud **pendiente**.
  2. Llega **notificación + push al capitán** y queda registro en su bandeja.
  3. Mientras tanto, para el solicitante el equipo sale **deshabilitado** y no ve nada de él.
  4. El capitán **acepta** (el jugador pasa a activo; se avisa al jugador y al resto del equipo) o **rechaza** (se avisa al jugador).
  5. Un jugador no puede solicitar dos veces ni si ya es miembro.

### 7.5 Ceder la capitanía y salir
- El capitán puede **ceder la capitanía** a cualquier jugador activo **con cuenta** (un compañero sin cuenta no puede ser capitán); se avisa al equipo.
- Un jugador normal puede **salir**; se avisa al capitán.
- El **capitán no puede salir** mientras haya otros jugadores **con cuenta**: antes debe ceder la capitanía.
- Si sale el **último jugador con cuenta** (aunque queden compañeros sin cuenta), el equipo se **disuelve**: queda inactivo, los compañeros sin cuenta salen con él y se **da de baja de todas sus competiciones** (con los efectos del apartado 9.8).

### 7.6 Compañeros sin cuenta
Para jugadores que quieren jugar pero **no quieren darse de alta en la app**:
1. En la ficha del equipo, el **capitán** escribe el **nombre** (2 letras o más) y, si quiere, un **teléfono**. No se permite repetir nombre dentro del equipo.
2. El compañero queda como **jugador activo**: **cuenta para el mínimo de jugadores** (2 en pádel) y para inscribir al equipo.
3. **No tiene acceso a la app ni recibe avisos**: el capitán es quien gestiona todo (el sistema no le envía notificaciones).
4. El capitán puede **quitarlo** cuando quiera. Siempre debe haber **al menos un capitán dado de alta**.
5. Si más adelante quiere darse de alta, puede unirse con el enlace de invitación del equipo; el capitán puede quitar entonces el registro sin cuenta.

### 7.7 Equipos con pocos jugadores
Un equipo por debajo del mínimo (2 en pádel, 1 en tenis; contando los compañeros sin cuenta) **no puede inscribirse**. Si ya estaba inscrito y baja de ese mínimo antes de empezar la competición, **se retira automáticamente al empezar** y se avisa a sus jugadores.

---

## 8. Competiciones

### 8.1 Crear una competición (`/competition`)
| Campo | Detalle |
|---|---|
| Nombre | 3 letras o más |
| Tipo | **Liga** (todos contra todos) o **Torneo** (eliminatorias de partido único) |
| Deporte, categoría, zona | Obligatorios. La zona es la de los equipos que pueden apuntarse |
| **Nivel y margen** | Nivel de la competición (con la escala del deporte) y **margen de nivel** admitido (el formulario muestra el rango resultante, p. ej. «entre 3,00 y 4,00») |
| Acceso | **Abierta** o **Privada** (ver 8.3) |
| **¿Quién reserva las pistas?** | **Los equipos** (el local reserva y el rival acepta) o **El organizador** (reserva él y los equipos solo reciben el aviso) |
| Mínimo / máximo de equipos | Liga: mínimo 2, máximo 32. Torneo: **mínimo 4, máximo 16** |
| Ida y vuelta | Solo ligas (un torneo es siempre de partido único) |
| Inicio | No puede estar en el pasado. Fin: opcional |
| **Fechas sin juego** | Periodos (desde, hasta, motivo) en los que no se juega (ver 8.9) |
| Sede de referencia | Opcional |
| **Divisiones** | Solo ligas: enlazar como división inferior de otra liga (ver 8.12) |
| Puntuación | Solo ligas: victoria, empate y derrota (0 a 10; la victoria debe dar al menos tantos puntos como las demás). Por defecto **3 · 0 · 1** |
| Organizador | Nombre, **email y teléfono** de contacto (se rellenan con el perfil) |
| Descripción y reglas | Texto libre. La pantalla recuerda las reglas que aplica la app (aplazar hasta 30 días, expulsión por incomparecencias) |

Mientras se rellena se muestra el **resumen del formato** («entre X y Y jornadas, una por semana» o «N rondas de eliminatoria»).
Al guardar, la competición queda en estado **Inscripción abierta**.

### 8.2 Editar
Solo el organizador.
- **Sin empezar:** se puede cambiar casi todo. Con equipos ya inscritos **no** se puede cambiar el tipo, el deporte, la categoría, el nivel, el margen de nivel ni la zona, y el máximo no puede quedar por debajo de los equipos ya aceptados.
- **En curso:** solo descripción, reglas y datos de contacto.
- **Finalizada o cancelada:** no se puede editar (una cancelada se puede **reabrir**, 8.11).

### 8.3 Acceso
| | Aparece en las búsquedas | Cómo se entra |
|---|---|---|
| **Abierta** | Sí | Directamente (si el equipo cumple los requisitos). Si el organizador activó **«aprobar cada inscripción»**, se crea una solicitud que él acepta o rechaza |
| **Privada** | **No** | Con el **código de 6 cifras** (o el enlace de invitación): entra **sin solicitud**. Con un código incorrecto se rechaza. El organizador puede **generar un código nuevo** (el anterior deja de valer) |

### 8.4 Apuntar un equipo
Solo el **capitán** inscribe a su equipo (si tiene varios, elige cuál). La app evalúa **todas** las condiciones y muestra **todos** los motivos si alguna falla:
1. La competición debe estar **sin empezar**.
2. El equipo debe estar activo.
3. Mismo **deporte**.
4. **Nivel dentro del margen** de la competición (el mensaje indica el nivel del equipo y el rango admitido).
5. Categoría compatible: competición **mixta** admite equipos mixtos, masculinos y femeninos; competición masculina o femenina exige coincidencia exacta.
6. Misma **zona** (la del centro del equipo).
7. Mínimo de **jugadores activos** (pádel 2, tenis 1; cuentan los compañeros sin cuenta).
8. El equipo no debe estar ya inscrito ni con solicitud pendiente.
9. Que **queden plazas** (equipos aceptados < máximo).
10. Ningún jugador del equipo puede estar ya en **otro equipo de la misma competición**.

Resultado:
- Inscripción directa → el equipo queda **aceptado**; se avisa a sus jugadores y al organizador.
- Con aprobación → queda **pendiente**; se avisa al organizador, que al aceptar vuelve a comprobar las condiciones (por ejemplo, si ya no quedan plazas).

### 8.5 Gestión por el organizador (panel de la competición)
- Ver y **aceptar/rechazar solicitudes** pendientes.
- **Retirar** un equipo inscrito (se avisa a sus jugadores).
- Ver y **compartir el código** de una competición privada, o generar uno nuevo.
- **Iniciar ahora** (si hay equipos suficientes), **editar**, **cancelar** y, si está cancelada, **reabrir**.
- Si las divisiones han terminado: **crear la nueva temporada** (8.12).

### 8.6 Baja de un equipo
- **Antes de empezar:** la plaza queda libre. Se avisa al organizador.
- **Con la competición en marcha:** ver 9.8.

### 8.7 Inicio de la competición
Ocurre de **dos formas**:
- **Automática:** el día de inicio (o cuando se alcance el mínimo si faltaban equipos). Revisa que haya equipos suficientes (al menos el mínimo; en un torneo, siempre 4 o más; en una liga, 2 o más).
- **Manual:** el organizador pulsa «Iniciar ahora»; la fecha de inicio pasa a hoy.

Si el día de inicio **faltan equipos**: no empieza, se avisa al organizador (**un aviso al día como máximo**) y empezará sola en cuanto se alcance el mínimo.

Al empezar:
1. Se retiran los equipos que ya no cumplen el mínimo de jugadores.
2. Se **genera el calendario** (liga, 8.8) o el **cuadro** (torneo, 8.10).
3. La competición pasa a **En curso**; si no tenía fecha de fin, se rellena con la del último partido previsto.
4. Se avisa a todos los jugadores de los equipos inscritos.

### 8.8 El calendario de una liga
- Se hace un **sorteo** del orden de los equipos y se genera un «todos contra todos» (método del círculo): en cada jornada **cada equipo juega como mucho un partido** y a lo largo de la liga **todos juegan contra todos una vez** (dos con ida y vuelta).
- **Una jornada por semana.** La primera semana es la del **primer lunes posterior a inicio + 7 días** (así hay una semana de aviso), saltando las semanas sin juego.
- **Local y visitante** se alternan para que cada equipo juegue de local y de visitante de forma equilibrada. En **ida y vuelta**, la vuelta repite las jornadas con local y visitante invertidos.
- Con un **número impar** de equipos, uno **descansa** cada jornada.
- Ejemplo: 4 equipos, solo ida → 3 jornadas y 6 partidos; con ida y vuelta → 6 jornadas y 12 partidos.
- El calendario fija **quién juega con quién y en qué semana**; el **día y la hora** se acuerdan después con la reserva, usando la disponibilidad de ambos equipos para sugerir huecos.

### 8.9 Fechas sin juego
- El organizador define uno o varios periodos (desde, hasta, motivo), por ejemplo «21 dic – 10 ene · Navidad» o «agosto».
- Una **semana se salta** del calendario si **todos sus días** (lunes a domingo) caen dentro de periodos sin juego: las jornadas siguientes se desplazan. Si el periodo cubre solo parte de una semana, esa semana se juega, pero **no se puede reservar pista en los días sin juego**.
- También se saltan al aplazar un partido (no se ofrecen semanas sin juego) y al generar las rondas de un torneo.
- Los periodos se pueden editar mientras la competición no haya empezado.

### 8.10 Torneos de eliminatorias (partido único)
- **4 a 16 equipos.** Quien gana pasa a la siguiente ronda; quien pierde queda **eliminado**.
- Al empezar se hace el **sorteo del cuadro**. Si el número de equipos no es potencia de 2 (por ejemplo, 5, 6 o 11), algunos equipos quedan **exentos** y pasan directos a la 2.ª ronda (se reparten arriba y abajo del cuadro y se les avisa).
- Rondas: Octavos de final (16), Cuartos de final, Semifinales y Final. **Cada ronda ocupa una semana.**
- **La siguiente ronda se crea sola** cuando **todos** los partidos de la anterior están resueltos (jugado, incomparecencia o rival retirado). Se avisa a los equipos que **pasan** («¡Pasáis de ronda!») y a los **eliminados**. La semana de la nueva ronda es la planificada o, si la anterior se alargó, el siguiente lunes (siempre una semana jugable).
- Si un equipo **se retira**, su rival **pasa de ronda** directamente.
- **Perder por incomparecencia es perder**: el equipo queda eliminado (la regla de expulsión por 2 incomparecencias solo se aplica a las ligas).
- Al jugarse la **final** el torneo termina y se anota el **campeón**.
- Los partidos funcionan igual que en una liga (reserva, resultado, aplazamiento...). No hay tabla de clasificación: hay una pestaña **Cuadro**.

### 8.11 Fin, cancelación y reapertura
- Una **liga termina sola** cuando **todos sus partidos están resueltos** (jugados, perdidos por incomparecencia o descansos). Se avisa a todos los participantes y se enlaza a la clasificación final. Un **torneo** termina al jugarse la final.
- El organizador puede **cancelarla** mientras esté sin empezar o en curso; se avisa a todos. La app recuerda en qué estado estaba.
- El organizador puede **reabrir una competición cancelada**: vuelve **al estado en el que estaba** (con inscripción abierta o en curso) y se avisa a los participantes. Una competición **finalizada** no se puede reabrir.

### 8.12 Divisiones (ligas relacionadas) y temporadas
**Configurar el enlace** (en la liga **inferior**, apartado «Divisiones» del formulario):
- Se elige la liga de la que esta es la división **inferior** (la «superior»). Se configuran **cuántos equipos ascienden** (los primeros de esta liga) y **cuántos descienden** a ella (los últimos de la superior): «el último», «los dos últimos», etc.
- Reglas: ambas son **ligas** (no torneos), del **mismo deporte, categoría y zona**, organizadas por la **misma persona**; la **división superior no puede tener menos nivel** que la inferior (puede ser igual); una superior solo tiene **una** inferior; no se permiten ciclos; los equipos que ascienden deben ser al menos 1 y menos que el mínimo de equipos de la liga, y los que descienden menos que el mínimo de la superior.
- Se pueden encadenar: Primera ← Segunda ← Tercera ← Cuarta...
- En la pestaña **Información** se ve la división superior e inferior con sus ascensos y descensos.

**Cerrar la temporada:** cuando **todas las divisiones enlazadas han terminado**, el organizador elige la **fecha de inicio** y pulsa **Crear nueva temporada**:
1. Se crean las ligas de la temporada siguiente (nombre con «(T2)», «(T3)»...), enlazadas entre sí igual que las anteriores y con inscripción abierta.
2. Los equipos pasan según la **clasificación final**: **ascienden** los primeros de cada inferior, **descienden** los últimos de cada superior y **el resto continúa** en su división. Los equipos **expulsados o dados de baja** no pasan.
3. Los equipos quedan **inscritos automáticamente** (sin repetir las comprobaciones de nivel, porque el ascenso o descenso lo decide la clasificación) y se avisa a sus jugadores: «¡Ascenso!», «Descenso» o «Nueva temporada».
4. El máximo de equipos de la nueva liga se amplía si hace falta para que quepan todos.
5. La nueva temporada **solo se puede crear una vez**.

### 8.13 Pantalla de la competición (`/competition/:id`)
Cabecera con estado, tipo, deporte, categoría y nivel. Según el usuario: **apuntar un equipo**, **mis equipos aquí** (con «Darse de baja» para el capitán), **panel del organizador** y, si está cancelada, el botón **Reabrir**. Pestañas:
1. **Información:** zona, nivel y margen, formato, quién reserva, fechas sin juego, divisiones, equipos, fechas, puntuación (ligas), sede, organizador (su **email y teléfono solo los ven los participantes**), descripción, reglas y equipos inscritos.
2. **Cuadro** (solo torneos): rondas con sus partidos, equipos por determinar y exentos, y el campeón.
3. **Calendario / Partidos:** jornadas (o rondas) con sus partidos, estado, fecha, lugar y resultado.
4. **Resultados:** partidos cerrados, los más recientes primero.
5. **Clasificación** (solo ligas, apartado 10).
6. **Estadísticas** (apartado 10).

---

## 9. El partido

### 9.1 Estados
| Estado | Significado | Quién debe actuar |
|---|---|---|
| **Pendiente de reserva** | Jornada programada, sin pista | Equipo **local** (o el **organizador** si reserva él) |
| **Reserva por aceptar** | El local ha informado de la reserva | Equipo **visitante** |
| **Reservado** | Reserva aceptada (o hecha por el organizador) | – (jugar) |
| **Resultado por confirmar** | Un equipo informó del resultado | El **otro** equipo |
| **Finalizado** | Resultado confirmado | – |
| **Resultado en disputa** | El rival no está de acuerdo | **Organizador** |
| **No presentado (por confirmar)** | Un equipo denuncia la incomparecencia del rival | **Organizador** |
| **No presentado** | Derrota por incomparecencia (o por aplazar fuera de plazo) confirmada | – |
| **Descansa** | El rival se dio de baja o fue expulsado: no se juega | – |

```
Pendiente de reserva ──(local informa)──▶ Reserva por aceptar ──(rival acepta o pasan 48 h)──▶ Reservado
      │  ▲                                        │ rechaza (con motivo)                              │
      │  └────────────────────────────────────────┘                                                   │ (se juega)
      └──(organizador reserva, si le toca a él)────────────────────────────────────────────────────▶   ▼
 Finalizado ◀──(rival confirma o pasan 48 h)── Resultado por confirmar ◀──(cualquiera informa)── Reservado
                                                      │ discute
                                                      ▼
                                              Resultado en disputa ──(organizador fija el resultado)──▶ Finalizado
 Cualquier estado abierto ──(denuncia)──▶ No presentado (por confirmar) ──(organizador o 72 h)──▶ No presentado
 Cualquier estado abierto ──(aplazar)──▶ Pendiente de reserva (en otra semana, máx. 30 días tras la original)
 Aplazado y sin jugar tras 30 días ──▶ No presentado (pierde el equipo que aplazó)
```

### 9.2 Paso a paso de un partido
1. **Aviso (7 días antes de la semana).** Los dos equipos reciben «Próximo partido». Si reservan los equipos, al local se le dice que **debe reservar**; si reserva el organizador, se les dice que **él se encarga**.
2. **Recordatorio (3 días antes)**, solo a quien debe reservar (el local, o el organizador) y solo si sigue sin pista.
3. **Reserva.**
   - **Si reservan los equipos:** el local reserva pista por su cuenta (fuera de la app) en el club que quiera, dentro del horario común, y la **registra** en la app: club (de la lista o escrito), pista (opcional), día y hora. El local puede **cambiar** la reserva mientras el rival no la haya aceptado. El **rival** la **acepta** o **rechaza** (con motivo opcional); si rechaza, el partido vuelve a «Pendiente de reserva» y se avisa al local con el motivo; si **no responde en 48 h**, se acepta sola.
   - **Si reserva el organizador:** el organizador registra la reserva y queda **confirmada directamente** (los equipos reciben «Pista asignada», sin tener que aceptar). Puede cambiarla mientras el partido no haya empezado. Los equipos no reservan nada; si no les viene bien, pueden **aplazar**.
   - En ambos casos la app **sugiere huecos** en los que coinciden las disponibilidades de los dos equipos esa semana (mínimo 90 min). Si no coinciden, avisa de que deben acordarlo por teléfono.
   - Reglas de la reserva: debe ser **futura**, estar **dentro de la semana de la jornada o los 7 días de margen siguientes** y **no caer en un día sin juego**.
4. **Recordatorio (24 h antes)** a todos los jugadores de los dos equipos.
5. **Se juega.**
6. **Recordatorio de resultado (2 h después del inicio).**
7. **Cualquiera de los dos equipos informa el resultado** (solo a partir de la hora de la reserva, o desde el inicio de la semana si no hubo reserva).
8. **El otro equipo** lo **confirma** (queda cerrado) o lo **discute** (decide el organizador). Si **no responde en 48 h**, se da por bueno.
9. Al cerrarse, el resultado **cuenta en la clasificación** (o decide quién pasa de ronda en un torneo) y se comprueba si la competición ha terminado.

### 9.3 Introducir el resultado
- Se introducen los **juegos de cada set**, hasta tres.
- **Validación:**
  - Set normal: 6-0 a 6-4, 7-5 o 7-6.
  - **Súper tie-break** (solo como último set): a 10 con 2 de diferencia (10-8, 11-9...).
  - El partido es al **mejor de 3 sets**: no puede haber un solo set ni sets de más tras decidirse.
- La app dice en vivo si es válido y **calcula sola el ganador**.
- En pádel y tenis no hay empates: el ganador siempre sale de los sets.

### 9.4 Desacuerdos y organizador
- Quien discute puede escribir un motivo. El partido pasa a «en disputa» y se avisa al **organizador y al equipo que informó**.
- Los equipos tienen en la pantalla el **teléfono del rival** y el **contacto del organizador**.
- El **organizador** puede **fijar o corregir** el resultado de cualquier partido (con sets, o dando una derrota por incomparecencia), incluso con la competición ya finalizada. Se avisa a los dos equipos.

### 9.5 Aplazar un partido
1. **Quién:** cualquiera de los dos equipos o el organizador, mientras el partido no haya sido jugado (estados pendiente de reserva, reserva por aceptar o reservado).
2. **Cómo:** botón «Aplazar partido» en la pantalla del partido: se elige la **nueva semana**, el **motivo** (no coinciden los horarios, lesión u otro, con texto) y se confirma.
3. **Nuevas semanas posibles:** las siguientes a la actual, **hasta 30 días después de la semana original** del partido, sin contar semanas sin juego ni semanas ya pasadas. Si no queda ninguna, el botón no aparece.
4. **Efectos:**
   - el partido pasa a la nueva semana y vuelve a «Pendiente de reserva» (se borra la reserva);
   - **se reinician los avisos**: anuncio 7 días antes de la nueva semana, recordatorios...;
   - se avisa al **rival y al organizador** (o a los dos equipos si lo aplaza el organizador);
   - queda un **historial de aplazamientos** visible en el partido.
5. **Límite de un mes:** se puede aplazar varias veces, pero siempre dentro de los 30 días. El plazo se cuenta desde la **semana original** y no se reinicia.
6. **Consecuencia:** si el partido aplazado por un equipo **no se juega antes de acabar el plazo**, **pierde ese equipo** (6-0 6-0 para el rival) automáticamente, y se avisa a los dos equipos y al organizador. Esta derrota **no cuenta como incomparecencia** a efectos de expulsión. Si lo aplazó el organizador, no hay penalización (se avisa al organizador cuando se pasa el margen).

### 9.6 Equipo que no se presenta
1. Un equipo pulsa **«El rival no se ha presentado»**. Solo aparece cuando:
   - hay reserva aceptada y han pasado **15 min** de su hora; o
   - no hay reserva aceptada y **ya terminó la semana** de la jornada.
2. Se avisa al **organizador** y al equipo denunciado.
3. El organizador **confirma** (derrota **6-0 6-0** para el ausente, avisa a ambos) o **rechaza** (el partido vuelve a su estado anterior).
4. Si el organizador no actúa, se **confirma sola a las 72 h**.
5. El organizador también puede dar la derrota por incomparecencia directamente al fijar un resultado.

### 9.7 Expulsión por incomparecencias (ligas)
- Cada incomparecencia **confirmada** cuenta como una «falta» del equipo.
- Un equipo es **expulsado** de la liga si acumula **2 incomparecencias seguidas** (en sus partidos ya cerrados, por orden de jornada) o **3 en total**.
- Al expulsarlo: su inscripción pasa a **Expulsado**; sus partidos ya jugados **se conservan** y puntúan; los **pendientes** pasan a «Descansa» y se avisa a los rivales afectados; aparece como **«Expulsado»** en la clasificación; se avisa a sus jugadores y al organizador.
- Perder por aplazar fuera de plazo no cuenta; ganar por incomparecencia del rival tampoco cuenta contra el ganador.
- En un **torneo** no aplica (perder ya es quedar eliminado).

### 9.8 Bajas y descansos
- Si un equipo se da de baja (o el organizador lo retira) **con la competición en marcha**:
  - sus partidos **ya jugados se conservan** y siguen puntuando;
  - los **pendientes** (sin reserva, con reserva propuesta o reservados) pasan a **«Descansa»** y se avisa a los rivales afectados («esta jornada no juegas»); **en un torneo el rival pasa de ronda**;
  - en la clasificación aparece marcado **«De baja»**.
- Un partido que **no se resuelve** pasados 7 días desde que acabó su semana genera un **aviso al organizador** (no se decide nada solo: se parte de la buena fe y el organizador decide).

---

## 10. Clasificación y estadísticas

La **clasificación no se guarda**: se **calcula al vuelo** con los resultados cerrados (solo en ligas).
- **Puntos:** los de la competición (por defecto victoria 3, empate 0, derrota 1).
- **Desempates, en este orden:** 1) enfrentamiento directo entre los empatados, 2) diferencia de sets, 3) diferencia de juegos, 4) juegos a favor, 5) nombre.
- Columnas: posición, equipo, partidos jugados, ganados (y empatados si la liga los admite), perdidos, sets a favor/en contra, juegos a favor/en contra y puntos, más la **racha de los últimos 5 partidos** (verde ganado, rojo perdido).
- Un súper tie-break cuenta como **un juego**.
- Los equipos que salieron siguen apareciendo, atenuados y marcados **«De baja»** o **«Expulsado»**.

**Estadísticas visuales** (pestaña de la competición): barra de **progreso** (partidos jugados), **% de victorias del equipo local**, **mejor ataque**, **mejor defensa**, **racha de victorias más larga** y, en ligas, un **gráfico de puntos acumulados por jornada** de cada equipo.

---

## 11. Notificaciones

**Regla de oro:** cada usuario recibe solo lo que afecta a **sus equipos o sus competiciones**.
- Todo aviso queda **siempre en la bandeja** (`/notifications`), con contador de no leídas en el botón «Avisos».
- Si el usuario activó los avisos en el móvil, los marcados con **Push = Sí** también llegan como notificación del sistema (requiere la app instalada, apartado 15).
- Los avisos de **gestión** van al capitán o al organizador; los **informativos del partido** van a **todos los jugadores activos** de los equipos implicados.
- Quien realiza la acción **no se notifica a sí mismo**.
- Los **compañeros sin cuenta no reciben avisos**.
- Tocar un aviso lo marca como leído y **lleva a la pantalla** relacionada. Se puede marcar todo como leído y borrar uno o todos.

| Aviso | Cuándo se genera | Destinatarios | Push |
|---|---|---|---|
| Solicitud para unirse al equipo | Un jugador solicita unirse a un equipo | Capitán del equipo | Sí |
| Solicitud aceptada | El capitán acepta la solicitud | Jugador solicitante | Sí |
| Solicitud rechazada | El capitán rechaza la solicitud | Jugador solicitante | No (solo bandeja) |
| Nuevo compañero | Entra un jugador (aceptado o por enlace/código) | Jugadores activos del equipo | Sí |
| Baja en el equipo | Un jugador abandona el equipo | Capitán del equipo | No (solo bandeja) |
| Nuevo capitán | El capitán cede la capitanía | Jugadores activos del equipo | No (solo bandeja) |
| Solicitud de inscripción | Un equipo pide entrar en una competición abierta con aprobación | Organizador | Sí |
| Inscripción confirmada | Inscripción directa, o aprobada por el organizador | Jugadores activos del equipo | Sí |
| Inscripción rechazada | El organizador rechaza la solicitud | Jugadores activos del equipo | Sí |
| Nuevo equipo inscrito | Se inscribe un equipo (sin aprobación) | Organizador | No (solo bandeja) |
| Baja en la competición | Un capitán da de baja a su equipo | Organizador y equipos rivales afectados | Sí |
| Equipo retirado de la competición | El organizador retira un equipo, o el equipo deja de cumplir el mínimo de jugadores al empezar | Jugadores activos del equipo retirado | Sí |
| Faltan equipos para empezar | Llega la fecha de inicio y faltan equipos (máximo 1 aviso al día) | Organizador | Sí |
| ¡Empieza la competición! | Se genera el calendario y empieza la competición | Jugadores de todos los equipos inscritos | Sí |
| Competición finalizada | Todos los partidos quedan resueltos | Jugadores de todos los equipos inscritos | Sí |
| Competición cancelada | El organizador cancela la competición | Jugadores de todos los equipos inscritos | Sí |
| Próximo partido · jornada 3 | 7 días antes del inicio de la semana de la jornada (y al generar el calendario si ya falta menos) | Jugadores activos de los dos equipos | Sí |
| Reserva pendiente | 3 días antes de la semana de la jornada, si aún no hay reserva | Jugadores del equipo local | Sí |
| Reserva por confirmar | El local informa de la reserva | Jugadores del equipo visitante | Sí |
| Reserva aceptada | El rival acepta la reserva | Jugadores del equipo local | Sí |
| Reserva aceptada automáticamente | Pasan 48 h sin respuesta a la reserva | Jugadores activos de los dos equipos | No (solo bandeja) |
| Reserva rechazada | El rival rechaza la reserva | Jugadores del equipo local | Sí |
| Partido mañana | 24 h antes de la hora de la reserva | Jugadores activos de los dos equipos | Sí |
| Introduce el resultado | 2 h después del inicio del partido, si aún no hay resultado | Jugadores activos de los dos equipos | Sí |
| Resultado por confirmar | Un equipo informa del resultado | Jugadores del equipo que no informó | Sí |
| Resultado confirmado | El rival confirma el resultado | Jugadores del equipo que informó | No (solo bandeja) |
| Resultado confirmado automáticamente | Pasan 48 h sin respuesta al resultado | Jugadores activos de los dos equipos | No (solo bandeja) |
| Resultado en disputa | El rival discute el resultado | Organizador y equipo que informó | Sí |
| Resultado fijado por el organizador | El organizador fija o corrige el resultado | Jugadores activos de los dos equipos | Sí |
| Incomparecencia denunciada | Un equipo denuncia que el rival no se presentó | Organizador y equipo denunciado | Sí |
| Incomparecencia confirmada | El organizador confirma (o pasan 72 h) | Jugadores activos de los dos equipos | Sí |
| Incomparecencia no aceptada | El organizador rechaza la denuncia | Jugadores activos de los dos equipos | No (solo bandeja) |
| Partido fuera de plazo | Pasan 7 días desde el fin de la semana de la jornada sin resolver el partido | Organizador | Sí |
| Descansas esta jornada | Un equipo se da de baja o es expulsado y su partido pendiente pasa a "descansa" | Equipos rivales de un equipo dado de baja | No (solo bandeja) |
| Pista asignada | El organizador reserva la pista (liga con reservas del organizador) | Jugadores activos de los dos equipos | Sí |
| Partido sin pista | 3 días antes de la semana de la jornada, si el partido sigue sin pista (liga con reservas del organizador) | Organizador | Sí |
| Partido aplazado | Un equipo o el organizador aplaza un partido a otra semana | Equipo rival y organizador (los dos equipos si lo aplaza el organizador) | Sí |
| Derrota por aplazamiento | Un partido aplazado no se juega antes de 30 días desde su semana original | Jugadores de los dos equipos y organizador | Sí |
| Equipo expulsado | Un equipo acumula 2 incomparecencias seguidas o 3 en total | Jugadores del equipo expulsado y organizador | Sí |
| ¡Pasáis de ronda! | Pasa de ronda (o queda exento en la 1.ª ronda) | Jugadores del equipo que pasa de ronda | Sí |
| Eliminados | Pierde su partido y queda eliminado | Jugadores del equipo eliminado | Sí |
| Competición reabierta | El organizador reabre una competición cancelada | Jugadores de todos los equipos inscritos | Sí |
| ¡Ascenso! | El organizador crea la nueva temporada y el equipo asciende | Jugadores del equipo que asciende | Sí |
| Descenso | El organizador crea la nueva temporada y el equipo desciende | Jugadores del equipo que desciende | Sí |
| Nueva temporada | El organizador crea la nueva temporada y el equipo continúa en su división | Jugadores del equipo que continúa | No (solo bandeja) |


> La matriz de arriba sale directamente del código (`src/app/core/logic/notifications.ts`): si se cambia allí, este documento se puede regenerar.

---

## 12. Procesos automáticos

En Supabase, el **servidor** ejecuta estos procesos cada cinco minutos mediante Cron y una Edge Function protegida. En modo mock, la app los ejecuta cada 30 segundos mientras haya una sesión abierta (y al abrir la app).

| Proceso | Qué hace |
|---|---|
| **Inicio de competiciones** | Si la fecha de inicio ha llegado: retira los equipos que ya no cumplen, y si hay equipos suficientes genera el calendario (o el cuadro) y la pone «En curso»; si no, avisa al organizador (máx. 1 vez al día) |
| **Anuncio de partido** | 7 días antes de la semana de la jornada, avisa a los dos equipos |
| **Recordatorio de reserva** | 3 días antes, al local (o al organizador si reserva él) si no hay pista |
| **Aceptación automática de reserva** | A las 48 h sin respuesta del rival |
| **Recordatorio del día anterior** | 24 h antes de la hora de la reserva |
| **Recordatorio de resultado** | 2 h después del inicio del partido |
| **Confirmación automática de resultado** | A las 48 h sin respuesta del rival |
| **Confirmación automática de incomparecencia** | A las 72 h sin respuesta del organizador |
| **Derrota por aplazamiento** | Cuando un partido aplazado por un equipo no se ha jugado a los 30 días de su semana original |
| **Expulsión por incomparecencias** | Tras cada incomparecencia confirmada (2 seguidas o 3 en total) |
| **Aviso de partido fuera de plazo** | 7 días después de acabar la semana de la jornada, al organizador |
| **Siguiente ronda de un torneo** | Cuando se resuelve el último partido de una ronda |
| **Cierre de competición** | Cuando todos los partidos están resueltos (se comprueba tras cada cambio) |

Cada aviso se envía **una sola vez** por partido (queda anotado en el propio partido).

---

## 13. Mapa de pantallas

| Ruta | Pantalla | Acceso |
|---|---|---|
| `/` | Portada: deportes (pádel y tenis activos), cómo funciona, **cómo instalar la app**, accesos | Público |
| `/login` · `/register` | Entrar · Crear cuenta | Solo sin sesión |
| `/user-profile` | Perfil / alta de perfil | Con sesión |
| `/dashboard` | Panel: pendientes, partidos, equipos, campeonatos | Con perfil |
| `/notifications` | Bandeja de notificaciones, activación de avisos y guía de instalación | Con perfil |
| `/team` · `/team/:id/edit` | Crear · editar equipo | Con perfil (editar: capitán) |
| `/team/join` | Buscar equipo / entrar con código | Con perfil |
| `/team/:id` | Ficha del equipo (jugadores, compañeros sin cuenta, invitaciones) | Miembros activos |
| `/sports-center` | Alta de centro deportivo | Con perfil |
| `/competition` · `/competition/:id/edit` | Crear · editar competición | Con perfil (editar: organizador) |
| `/competition/join` | Buscar competiciones abiertas / entrar con código | Con perfil |
| `/competition/:id` | Competición con pestañas y paneles | Con perfil |
| `/classification/:id` | Clasificación a pantalla completa | Con perfil |
| `/games` | Mis partidos con filtros por estado y equipo | Con perfil |
| `/game/:id` | Detalle del partido y todas sus acciones (reserva, resultado, aplazar...) | Participantes y organizador |
| `/dev` | Herramientas de prueba (cambiar de usuario, avanzar el reloj) | Solo datos simulados |

---

## 14. Casos límite: qué ocurre si...

- **...el rival no responde a la reserva?** A las 48 h se acepta sola y se avisa a los dos equipos.
- **...no se pone nadie a reservar?** Recordatorio 3 días antes; si nada se mueve, 7 días después de acabar la semana se avisa al organizador, que decide (puede fijar un resultado o dar una incomparecencia).
- **...los dos equipos no tienen horarios en común?** La app lo dice en el partido y recomienda acordarlo por teléfono (se muestra el teléfono del rival) o **aplazar** el partido.
- **...un equipo aplaza y luego no puede jugar en ninguna semana?** Si pasan los 30 días desde la semana original sin jugarse, pierde automáticamente.
- **...el organizador aplaza un partido?** Se avisa a los dos equipos y no hay penalización para nadie.
- **...una semana cae entera en un periodo sin juego?** Se salta: las jornadas se desplazan una semana. Si solo cae parte, se juega pero sin reservas en esos días.
- **...los dos equipos informan el resultado a la vez?** Gana el primero en guardarse; el segundo ya no puede informar y debe confirmar o discutir.
- **...el rival discute el resultado?** Pasa a «en disputa»; decide el organizador y se avisa a todos.
- **...se informa mal un resultado sin querer?** El rival puede discutirlo, o el organizador corregirlo en cualquier momento.
- **...un equipo falta dos veces seguidas?** Queda expulsado de la liga: lo jugado se conserva y sus partidos pendientes pasan a «Descansa».
- **...se da de baja un equipo a mitad de liga?** Se conservan sus partidos jugados; los pendientes de sus rivales pasan a «Descansa».
- **...se da de baja un equipo a mitad de torneo?** Su rival pasa de ronda directamente.
- **...un torneo tiene 5, 6 o 11 equipos?** Algunos equipos pasan exentos a la 2.ª ronda.
- **...un equipo se queda con menos jugadores del mínimo?** No puede inscribirse; si ya lo estaba, se retira automáticamente al empezar. Los compañeros sin cuenta cuentan para el mínimo.
- **...el capitán quiere irse?** Debe ceder antes la capitanía a otro jugador con cuenta. Si solo quedan compañeros sin cuenta, el equipo se disuelve.
- **...llega la fecha de inicio y faltan equipos?** No empieza; se avisa al organizador (1 vez al día) y empezará al alcanzar el mínimo (o el organizador puede cancelarla).
- **...hay un número impar de equipos en una liga?** Cada jornada descansa uno distinto.
- **...un jugador está en dos equipos y ambos quieren entrar en la misma competición?** El segundo es rechazado: un jugador solo puede competir con un equipo por competición.
- **...una liga enlazada a otras termina?** El organizador puede crear la nueva temporada cuando **todas** las divisiones hayan terminado.
- **...un equipo que asciende no tiene el nivel de la liga superior?** Entra igualmente: el ascenso lo decide la clasificación.
- **...se cancela una competición por error?** El organizador la reabre y vuelve a su estado anterior.
- **...alguien usa un enlace de invitación sin cuenta?** Se guarda el código, se registra o entra, y se aplica automáticamente.
- **...alguien abre un partido que no es suyo?** Solo pueden verlo los jugadores de equipos de esa competición y el organizador.
- **...hay una versión nueva de la app?** Aparece un aviso «Nueva versión disponible» para actualizar con un toque.

---

## 15. Instalar la app y recibir avisos (PWA)

La app se puede instalar como PWA. En modo Supabase, el usuario puede activar push web con Firebase Cloud Messaging (FCM); en modo mock se muestran avisos locales mientras la app está abierta. El service worker FCM usa la clave pública VAPID y un ámbito separado del service worker PWA de Angular.
- **Pantalla de inicio (`/`):** sección «Instala la app para recibir avisos» con explicación, pestañas **iPhone / Android**, los pasos numerados con **ilustraciones** y cómo permitir las notificaciones.
  - iPhone: abrir en Safari → Compartir → «Añadir a pantalla de inicio» → abrir desde el icono → perfil → activar avisos → «Permitir» (y, si no apareció, Ajustes → Notificaciones).
  - Android: abrir en Chrome → menú ⋮ → «Instalar aplicación» → abrir desde el icono → perfil → activar avisos → «Permitir» (y, si se bloquearon, Ajustes → Aplicaciones → Notificaciones).
- La guía **detecta el dispositivo** (abre la pestaña que corresponde), muestra un botón **«Instalar app»** cuando el navegador lo permite, y si la app **ya está instalada** lo indica y lleva al perfil para activar los avisos.
- Versión plegable en el **perfil** (junto al interruptor de avisos) y en la **bandeja de notificaciones**.
- **Aviso de nueva versión:** la app comprueba si hay versión nueva al abrirse, cada 30 minutos y al volver a primer plano; cuando la hay, muestra un aviso inferior «Nueva versión disponible» con **Actualizar** / «Más tarde».

---

## 16. Tests y verificación

- Hay pruebas de lógica, servicios y escenarios en archivos `*.spec.ts`, incluidos ciclos de competición, partidos, divisiones e invitados. No mantener un total fijo aquí: puede cambiar al añadir o quitar casos.
- En la auditoría del 1 de enero de 2027, `tsc` y `ngc` finalizaron correctamente. `npm test -- --watch=false --browsers=ChromeHeadless` y `npm run build` abortaron dentro de esbuild con código 134 y sin diagnóstico Angular; no se consideran pruebas aprobadas. Consultar `README.md` para el estado verificado más reciente.

---

## 17. Estado actual y pendiente

**Disponible en Supabase:** Auth por contraseña/Google y recuperación de contraseña, perfiles y avatares, centros, equipos, competiciones, inscripciones, partidos, notificaciones in-app, procesos programados, expulsiones por incomparecencias y creación transaccional de temporadas enlazadas.

**[Implementado] — FCM Web:**
- Registrar y revocar tokens por dispositivo mediante RPC autenticadas; la preferencia del perfil controla la encolación.
- Enviar desde `scheduled-tasks` mediante FCM HTTP v1. La cola conserva reintentos y desactiva tokens que FCM marca como inválidos.
- El service worker FCM opera en un ámbito separado, procesa mensajes en segundo plano y abre la ruta del aviso.

**[Pendiente] — validar push con dispositivos reales:**
- Probar alta, recepción con app abierta/en segundo plano, navegación desde el aviso y desactivación del dispositivo en navegadores compatibles.
- Confirmar comportamiento en iOS con la PWA instalada y revisar logs si Firebase rechaza un envío.

**[Pendiente] — validar antes de dar backend por cerrado:**
- Recorrer con cuentas reales Google/email, permisos RLS, inscripción y ciclo completo de partido/competición; el typecheck no valida autorización en producción.
- Confirmación de email y URL de retorno de recuperación configuradas y verificadas para cada dominio real.

**[Pendiente] — funcionalidad:**
- Exportar un partido al **calendario** del móvil.
- **Moderación** de centros (fusionar duplicados, borrar falsos) y un administrador de la app.
- Torneos con **repesca**, doble eliminatoria o fase de grupos (hoy solo partido único).
- Que un compañero sin cuenta pueda **reclamar** su ficha al registrarse (hoy el capitán lo quita y el jugador entra con el enlace de invitación).
