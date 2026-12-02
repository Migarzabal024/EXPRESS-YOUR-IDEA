# Express Your Idea — Arquitectura y decisiones

Registro de las decisiones de producto y técnicas tomadas hasta ahora, y de las que quedan
por cerrar. Se actualiza en cada etapa.

Actualizado: 02/12/2026 (v0.6.0: opacidad, links, reproductor y grabador)

## Decisiones de producto

- Se mantienen **todas** las funcionalidades del [MVP 0.1](MVP-0.1.md), incluido el audio.
- Plataforma: escritorio (Windows) ahora. Celular: no por el momento.
- Futuro: versión web para que otras personas la usen en el navegador, y opción de descargar e
  instalar localmente.
- Se suman funciones tipo Figma: panel de capas, marcos, panel de propiedades completo, guías
  inteligentes y ajuste, alinear/distribuir, transformaciones múltiples, minimapa, atajos de
  teclado, pegar y arrastrar archivos.

### Pensada para terceros (usuario final sin conocimientos técnicos)

- La persona usuaria **no instala nada más ni necesita saber SQL**: SQLite es una librería
  embebida dentro de la app. Se mantiene SQLite.
- Distribución: instalador `ExpressYourIdea-Setup-<versión>.exe` (NSIS, en español, por usuario
  sin administrador, accesos directos, abre al terminar; desinstalar no borra proyectos ni
  preferencias).
- Errores traducidos a mensajes con una acción concreta (permisos, disco lleno, archivo en uso por
  OneDrive, proyecto dañado). Los detalles técnicos van a
  `%APPDATA%/Express Your Idea/logs/main.log`. Si la app no puede iniciar muestra un diálogo;
  nunca se cierra en silencio.
- Ayuda dentro de la app (botón «?»): dónde se guarda, cómo copiar a otra PC, buscar, recuperar
  de la papelera.
- [GUIA-DE-USUARIO.md](../GUIA-DE-USUARIO.md) para quien instala; [DESARROLLO.md](DESARROLLO.md)
  para quien programa.
- Pendiente para distribución pública: firma de código (evita el aviso SmartScreen «Windows
  protegió su PC») y actualizaciones automáticas (electron-updater).

### Búsqueda

- **Lista de proyectos:** busca en nombre y descripción, ignora tildes y mayúsculas. Botón
  «Palabra exacta» (solo palabras completas). `"Comillas"` = frase exacta. El proyecto con el
  nombre exacto aparece primero con la marca «Nombre exacto». Filtro por uno o varios colores con
  contador, orden por recientes/nombre/color, Ctrl+F. Los filtros se conservan al entrar y salir
  de un proyecto.
- **Buscador interno por proyecto** (separado; Ctrl+F dentro del proyecto, panel izquierdo):
  palabras clave en textos, notas, títulos, pies de imagen y palabras clave de elementos, páginas,
  espacios y nombres de recursos. Filtros: tipo (Todo / Contenido / Espacios y páginas /
  Recursos), «Solo este espacio», «Palabra exacta», frases entre comillas. Resultados agrupados
  con fragmento y coincidencias resaltadas; al hacer clic se abre el espacio correspondiente
  (desde la Etapa 2 también enfocará el elemento en el lienzo).
- Diferencia intencional: en la lista de proyectos, sin modo exacto, se encuentran partes de
  palabra («diseno» → «Rediseño»). En el buscador interno se encuentran palabras que empiezan con
  lo escrito («dise» → «diseño», pero no «Rediseño»), que es lo que permite el índice.

### Lienzo (Etapa 2)

- Todas las herramientas de la barra funcionan: seleccionar, mano, texto, nota, rectángulo,
  círculo, flecha, dibujo, resaltador, imagen y audio.
- Tras crear un texto, nota, figura o flecha se vuelve a la herramienta de selección (como en
  Figma); dibujo y resaltador quedan activos para seguir trazando.
- Flecha arrastrada de un elemento a otro = **conexión** (tabla `connection`), que sigue a los
  elementos y sale del borde de cada figura (rectángulo o elipse). En el vacío = flecha suelta
  (elemento `shape` con `shape: 'arrow'`).
- Texto dentro de notas y figuras: doble clic o Enter. Formato: negrita, cursiva, subrayado y
  resaltado amarillo, con barra flotante y atajos.
- Imágenes y audios: botón, tecla, arrastrar desde el explorador o pegar. Se copian a
  `assets/images` y `assets/audio` del proyecto y quedan en el panel Recursos.
- Guardado automático 500 ms después del último cambio (y al cambiar de espacio o cerrar);
  la posición de la vista y el zoom también se guardan por espacio.
- En modo páginas se muestra una hoja A4 de referencia; las páginas múltiples son de la Etapa 4.

### Capas y grupos (Etapa 4, parte 1)

- Panel **Capas** a la izquierda, de adelante hacia atrás, con arrastrar y soltar (encima, debajo
  o dentro de un grupo), renombrar, ocultar y bloquear.
- Grupos anidados. Clic selecciona el grupo más externo; doble clic baja un nivel (como en Figma);
  con algo seleccionado dentro del grupo, los clics eligen a ese nivel. El siguiente doble clic
  edita el texto.
- Bloqueado = se ve pero no se selecciona ni se mueve desde el lienzo (sí desde el panel).
  Ocultar o bloquear un grupo afecta a todo su contenido.
- Atajos: Ctrl+G, Ctrl+Mayús+G, Ctrl+] / Ctrl+[ (con Mayús: al frente / al fondo),
  Ctrl+Mayús+H ocultar, Ctrl+Mayús+L bloquear.

### Tipografías, figuras y rotación (v0.4.0)

- 9 tipografías incluidas (paquetes `@fontsource`, sin internet): Moderna (Bricolage Grotesque),
  Sencilla (Inter), Redondeada (Nunito), Libro (Lora), Titular (Playfair Display), Condensada
  (Oswald), Manuscrita (Caveat), Marcador (Permanent Marker) y Código (JetBrains Mono). Una por
  elemento (`properties.fontFamily`), elegida en el panel derecho o en la barra de la herramienta.
- Herramienta **Formas** (S) con 12 figuras: rectángulo, terminal, círculo, rombo, paralelogramo,
  triángulo, hexágono, cilindro, documento, prisma, estrella y flecha gruesa. Todas con texto
  adentro; la figura de un elemento se puede cambiar después. Las flechas llegan al borde del rombo.
- **Rotación** de cualquier objeto con una manija (Mayús: de a 15°), campo de grados, botones de
  90° y «Enderezar». Un grupo gira entero alrededor de su centro. Redimensionar un objeto girado
  usa sus ejes propios y deja fijo el lado opuesto.
- Las flechas entre elementos se dibujan por encima de todo, para que un fondo no las tape.
- Copiar y pegar (Ctrl+C / Ctrl+V) incluye grupos y las flechas entre lo copiado; si el sistema no
  envía el evento de pegado, el teclado pega la copia interna.

### Temas de color (v0.5.0)

- 11 temas elegidos por la persona usuaria a partir de propuestas y de sus propias paletas:
  Papel, Noche, Pizarrón, Plano, Celeste, Violeta, Vino y cielo, Atardecer, Rosa marino,
  Mandarina y Lava, más «Igual que Windows» (Papel o Noche). Botón de paleta con muestras en lugar
  del botón sol/luna. Preferencia global (`user_settings.theme`), no por proyecto.
- Lo guardado en los proyectos no cambia con el tema. En los oscuros, los colores de nota se
  mezclan con el papel (`--note-mix`) y se escribe sobre ellas con el color del papel; el relleno
  blanco es «la hoja» (`--sheet`, el color de los paneles) con la tinta del tema.

### Opacidad, links, reproductor y grabador (v0.6.0)

- **Opacidad** de notas y figuras con relleno (`fillOpacity`) e **intensidad del texto**
  (`textOpacity`, mínimo 20 %), con controles deslizantes que valen un solo paso de Deshacer.
  Por debajo del 60 % de opacidad el texto usa la tinta del tema para seguir leyéndose.
- **Hipervínculos solo a páginas web** (decisión de la persona usuaria): links dentro del texto
  (Ctrl+K o botón de la barra de formato) y un enlace por objeto (`properties.link`) que se muestra
  como una etiqueta debajo. Un clic abre el navegador; mientras se escribe, Ctrl+clic.
- **Reproductor de audios de la computadora**, no solo música (decisión de la persona usuaria):
  lista de archivos elegidos con el selector, que no se copian; sigue sonando entre pantallas;
  aleatorio, repetir, volumen y teclas multimedia. No forma parte de los proyectos.
- **Grabador** con el micrófono: la grabación se guarda en `assets/audio` del proyecto (`.weba`,
  Opus) y aparece en el lienzo como cualquier audio. Al grabar se pausa la música.

## Decisiones técnicas

- Monorepo con npm workspaces: `packages/core` (dominio, casos de uso, contrato `EyiApi`),
  `packages/storage-sqlite` (SQLite + Drizzle), `packages/editor` (React, sin Electron),
  `apps/desktop` (Electron). Más adelante: `apps/web`.
- La interfaz solo habla con `EyiApi`. Escritorio = IPC sobre una lista blanca de canales;
  web = adaptador de navegador.
- Base global `app.db` (preferencias, recientes) separada de `project.db` (una por proyecto).
- Migraciones generadas con drizzle-kit, embebidas en el bundle y aplicadas con
  `PRAGMA user_version`. Migración 0001 = índice de búsqueda (personalizada).
- Índice de búsqueda: tabla virtual FTS5 `search_index` (tokenizer unicode61 sin tildes)
  mantenida solo por triggers sobre `project`, `workspace`, `canvas_page`, `canvas_element` y
  `asset`. Convención: los elementos guardan su texto buscable en `properties.plainText`,
  `title`, `caption` y `keywords` (lista).
- Sintaxis de búsqueda compartida en `packages/core/src/domain/search.ts`
  (`parseQuery`, `matchesText`, `buildFtsQuery`).
- better-sqlite3 13 (Node-API, precompilado para Windows/macOS/Linux): no hace falta recompilar
  para Electron. Verificado: la versión empaquetada para Windows carga SQLite, crea `app.db` y
  aplica migraciones con rutas de Windows.
- **`package-lock.json` versionado + `ignore-scripts=true` en `.npmrc`** (30/11/2026). Antes
  se instalaba sin lockfile, pero las dependencias indirectas cambiaron con el tiempo y la
  instalación desde cero dejó de funcionar (fallo de npm al resolver dependencias entre pares, y
  versiones nuevas incompatibles). Con lockfile, npm intentaba compilar better-sqlite3 con
  node-gyp; con los scripts de instalación desactivados eso no ocurre y se usan sus binarios
  precompilados. Electron descarga su programa al usarse, así que tampoco necesita scripts.
- Electron 45 descarga su binario la primera vez que se usa (`npm run dev`), no en `npm install`.
- Instalador: electron-builder + NSIS, más un zip portable (`npm run dist:win`). Las versiones
  publicadas se arman solas en GitHub Actions sobre Windows (`.github/workflows/windows-release.yml`)
  y se adjuntan a la Release. `publish: null` en electron-builder: la subida la hace el flujo.
- **Lienzo con HTML + SVG en lugar de Konva** (cambio respecto del MVP): un contenedor con
  `transform: translate() scale()` aplica zoom y desplazamiento; cada elemento es un `div`
  posicionado en coordenadas del lienzo; trazos, flechas y conexiones son SVG. Ventajas: texto
  enriquecido real y editable (contenteditable) sin sincronizar capas, reproductor de audio
  nativo, accesibilidad, y un PDF futuro con `printToPDF` donde el texto sigue siendo texto.
  Selección y manijas se dibujan en una capa de pantalla para que tengan tamaño fijo.
- **Texto enriquecido sin Tiptap**: `contenteditable` + `execCommand` para el formato básico del
  MVP. Al guardar y al mostrar, el HTML pasa por `sanitizeHtml` (lista blanca: b, i, u, br,
  div, span con color de fondo). Se guarda `html` y `plainText` (este último lo indexa la búsqueda).
- **Audio sin WaveSurfer**: reproductor propio con `<audio>` (play/pausa, barra para adelantar,
  tiempo). La forma de onda puede sumarse más adelante.
- **Trazos dentro de `properties`** del elemento (`points`, `vw`, `vh`, `color`, `width`) en
  lugar de la tabla `drawing_stroke`: un trazo = un elemento, más simple para historial y guardado.
  La tabla queda sin uso por ahora.
- Estado del lienzo en Zustand (`canvas-store.ts`). **Deshacer y rehacer por instantáneas**
  inmutables del documento (hasta 200 pasos); un gesto completo (mover, redimensionar) es un
  solo paso. Cada elemento modificado recibe un `updatedAt` nuevo y el guardado solo escribe esos
  (así el índice de búsqueda no se rehace entero).
- **Grupos sin cambios de esquema**: un grupo es un `canvas_element` de tipo `group`; los hijos lo
  referencian con `parent_group_id`. Nombre, oculto y bloqueado van en `properties` (`name`,
  `hidden`, `locked`). Lógica pura en `packages/editor/src/canvas/layers.ts` (con pruebas):
  `normalize` (en cada cambio) elimina grupos vacíos, ajusta el recuadro de cada grupo a su
  contenido y renumera los `zIndex` recorriendo el árbol para que los hijos de un grupo queden
  siempre juntos en el apilado.
- Figuras de diagrama en `packages/editor/src/canvas/shapes.tsx`: cada una es un trazado SVG
  calculado para el tamaño exacto del elemento (el trazo no se deforma al estirar) y un margen
  de texto propio. Rectángulo y círculo siguen con bordes de CSS.
- Rotación en `rotation` (columna existente), aplicada con `transform: rotate()` sobre el centro.
  Geometría pura y probada en `geometry.ts` (`rotatedBounds`, `rotateAround`, `resizeRotated`);
  los recuadros de grupos, la selección por recuadro y «ver todo» usan el recuadro girado.
- Guardado: `canvas:save` envía el documento completo del espacio; el repositorio hace la
  diferencia (alta, cambio, baja) en una transacción.
- Recursos: `assets:pickAndImport` (diálogo nativo en el proceso principal) y
  `assets:importData` (arrastrar o pegar). Formatos y límites en `packages/core/src/domain/canvas-doc.ts`
  (imágenes hasta 40 MB, audios hasta 300 MB).
- Protocolo `eyi-asset://<idProyecto>/assets/...`: el proceso principal solo sirve archivos de
  `assets/` de proyectos abiertos, con soporte de pedidos parciales (Range) para adelantar audios.
  La interfaz nunca ve rutas del disco.
- Seguridad: `contextIsolation` + `sandbox`, CSP estricta, validación con Zod en el proceso
  principal, `PathGuard` para rutas de proyecto, eliminar = papelera de Windows.
- Temas: datos en `packages/core/src/domain/themes.ts` (identificador, nombre, claro/oscuro y
  colores de muestra; los usa el menú y el proceso principal para el fondo de la ventana) y
  tokens completos en `app.css` bajo `:root[data-theme='…']`; `data-scheme` agrupa claros y
  oscuros. `light` y `dark` se conservan como identificadores de Papel y Noche, así las
  preferencias anteriores siguen valiendo. La columna es texto: sumar un tema no requiere migración.
- Links: `normalizeWebUrl` (`packages/core/src/domain/links.ts`) acepta solo http/https; lo usan
  `sanitizeHtml` (descarta cualquier otro `<a>`), el panel y el proceso principal antes de
  `shell.openExternal` (canal `system:openExternal`). Así un proyecto modificado afuera no puede
  abrir programas ni archivos.
- Reproductor: la lista vive en `reproductor.json` (datos de la app), con escritura atómica; solo
  rutas absolutas a archivos de audio. Se sirve por el esquema `eyi-media://track/<id>`: la
  interfaz nunca ve rutas y no puede pedir un archivo que no esté en la lista. Un único `Audio`
  fuera de las pantallas (`packages/editor/src/player`). Preferencias de volumen y repetición en
  `localStorage` (se pierden sin daño si no está disponible).
- Grabador: `getUserMedia` + `MediaRecorder`. Permisos del navegador interno restringidos en
  `restrictPermissions` (`apps/desktop/src/main/index.ts`): solo micrófono (audio, sin cámara) y
  solo para la propia app; todo lo demás se rechaza. Los webm grabados no traen duración:
  `readDuration` la calcula para que la barra de progreso funcione.
- Diseño visual: papel con cuadrícula de puntos, tinta grafito, acento amarillo resaltador
  (`#FFD84D`), tipografía Bricolage Grotesque incluida en la app. Ícono: tarjeta amarilla con
  una «E» grafito.

## Hoja de ruta

1. Fundamentos ✅ (búsqueda de proyectos, buscador interno, instalador para terceros)
2. Lienzo ✅ (selección, zoom, textos/notas/formas con formato, deshacer y rehacer, guardado
   automático; clic en resultado de búsqueda → enfocar elemento)
3. Contenido visual: imágenes, audio, dibujo, resaltador, conectores, figuras para diagramas,
   tipografías, rotación y panel de recursos ✅; faltan guías inteligentes
4. Organización: panel de capas, grupos, ocultar/bloquear y propiedades ✅; faltan páginas,
   marcos y contenedores
5. Persistencia, audio y exportación (autoguardado, respaldos, WaveSurfer, PDF, imagen, `.eyi`)
6. Versión web
7. Calidad y entrega (firma de código, actualizaciones automáticas, pruebas en Windows real)

## Pendientes por definir (antes de cada módulo)

- Comportamiento exacto de contenedores y anidamiento.
- Reglas de selección múltiple.
- Conectores al mover elementos.
- Política de autoguardado y recuperación ante cierres inesperados.
- Límites de tamaño y formatos importables.
- Reglas de exportación de páginas vs. lienzo infinito.
