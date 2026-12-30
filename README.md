# QRGFinder

**Shortwave Broadcast & Utility Station Identifier**
*by EB1TR*

## Desarrollo local

Desde QRGFinder, prepara la configuración pública del navegador y genera el catálogo antes de servirlo. Omite la copia si ya tienes configurado el receptor.

    cp html/config.example.js html/config.js
    python3 -m venv .venv
    .venv/bin/python -m pip install requests dbfread
    .venv/bin/python update.py

    cd html
    python3 -m http.server

Abrir http://localhost:8000 en un navegador con DecompressionStream. El mapa usa Leaflet y OpenStreetMap. El enlace html/data apunta a ../data/public. Solo se debe servir html/. El catálogo completo se descarga al navegador. Mantener el servicio en la red privada.

## Buscar

- ALL muestra todas las coincidencias, primero las activas.
- AHORA comprueba el día y la hora UTC. El inicio está incluido y el final excluido. Una emisión nocturna pertenece al día en que comienza.
- INTERVALO incluye las emisiones que se solapan con la ventana de escucha. Antes y Después admiten de 0 a 10080 minutos por separado y empiezan con 10 y 15. Ambos quedan desactivados en ALL, AHORA y con hora manual.
- La hora manual HHMM tiene prioridad y busca por hora sin día de la semana. Cambiar el selector borra la hora manual.
- **Grey Line** muestra el límite día/noche y el crepúsculo según la hora real, incluso con una hora de búsqueda manual. Se actualiza cada cinco segundos y recuerda si la ocultas.
- **Ctrl + clic** o **⌘ + clic** en una fila la oculta de la tabla y del mapa. Se mantiene oculta al paginar y en las actualizaciones automáticas. Vuelve al buscar o al cambiar la frecuencia del Web-888.
- La flecha de Azi y el abanico del mapa indican hacia dónde emite la antena. El tamaño y la apertura son simbólicos. La línea hasta el receptor muestra el trayecto. Los círculos representan ND (no direccional). Los valores vacíos, ambiguos como 000 o sin azimut válido quedan sin símbolo.
- Los resultados sin hora manual se recalculan cada minuto. ALL usa las mismas flechas y colores que INTERVALO para el día UTC completo. Los horarios sin emisión prevista hoy o sin datos válidos aparecen en gris. El mapa muestra la página actual. La paginación se adapta al alto disponible. En ventanas de escritorio desde 960 × 600 se mantiene la vista fija. En pantallas menores se permite desplazar la página. La web comprueba el catálogo cada minuto mientras está visible y al volver a la pestaña. Cuando cambia, repite la última consulta aplicada sin tocar los campos en edición y conserva la página si sigue disponible. Si falla la descarga, mantiene los resultados y vuelve a intentarlo.

## Preferencias locales

El navegador recuerda el modo, los minutos antes y después, el locator, las fuentes, las columnas visibles, el panel de filtros abierto o cerrado y el mapa claro u oscuro. Se guardan en localStorage por navegador, dirección y puerto. Se guardan también todos los filtros al editarlos. Al abrir la página se consulta automáticamente el catálogo. La primera visita muestra todas las emisiones paginadas en ALL. En visitas posteriores se respetan los filtros, el modo y las fuentes guardados. Limpiar restablece los filtros y conserva las preferencias de vista. La página de resultados y la emisión seleccionada no se guardan.

## Despliegue

GitHub Actions prueba cada push a `main` y publica la imagen Linux AMD64 (x86_64) en GHCR si las pruebas pasan. La etiqueta `latest` sigue la última publicación y `sha-xxxxxxx` identifica los siete primeros caracteres del commit. La imagen se construye sin catálogos ni credenciales de ILG.

Para añadir QRGFinder a un Compose existente, incorpora el servicio de [docker-compose.example.yml](docker-compose.example.yml) bajo `services`. Ajusta el puerto y usa un directorio de datos exclusivo, por ejemplo `./data/qrgfinder:/app/data`. Conserva las credenciales en el entorno privado de tu proyecto. Para instalar o actualizar solo este servicio, ejecuta desde ese proyecto

    docker compose pull qrgfinder
    docker compose up -d --no-deps qrgfinder

Para fijar la primera versión estable en Compose usa `image: ghcr.io/eb1tr/qrgfinder:v1.0.0`. La cabecera indica la versión de la imagen o el identificador de commit en compilaciones sin versión. El código local muestra `dev`.

Para publicar una versión, actualiza [CHANGELOG.md](CHANGELOG.md), crea el commit en `main`, marca ese commit con una etiqueta nueva `vX.Y.Z` y envía ambos juntos con `git push --atomic origin main vX.Y.Z`. El flujo de `main` publica la misma imagen con las tres etiquetas. Los siguientes commits sin etiqueta solo actualizan `latest` y su propia etiqueta de commit.

La publicación en GitHub no reinicia el servidor de casa. Para volver a una versión anterior, sustituye `latest` por la etiqueta de ese commit y repite ambos comandos.

### Instalación independiente

Copia los ejemplos una sola vez. Si tienes acceso a ILG, completa las dos variables en el archivo privado `.env` antes de iniciar Docker. Sin ellas se consultan las otras tres fuentes. Mantén las credenciales fuera de los archivos de ejemplo y de la carpeta html.

    cp docker-compose.example.yml compose.yaml
    cp .env.example .env
    chmod 600 .env

Para configurar el receptor en Docker, usa `WEB888_URL` como se explica más abajo. Si prefieres personalizar la configuración estática, copia `html/config.example.js` a `html/config.js`, edita la copia y activa el montaje comentado en `compose.yaml`. Estos ajustes son visibles en el navegador. El catálogo se genera al arrancar y puede tardar unos minutos.

Inicia el servicio con estos comandos.

    docker compose up -d --pull always
    docker compose logs -f

Un servicio en el puerto 8000 con ./data montado en /app/data. Para consultar ILG, definir ILG_USER e ILG_PASS en el entorno de Compose o en un archivo local .env junto a compose.yaml. Recrear con docker compose up -d tras cambiar las credenciales. Para comprobar cambios manualmente, ejecutar docker compose exec qrgfinder python update.py.

En desarrollo, prepara el entorno una sola vez desde QRGFinder con `python3 -m venv .venv` y `.venv/bin/python -m pip install requests dbfread`.

Para configurar ILG una vez, ejecuta `.venv/bin/python update.py --configurar-ilg` o `docker compose exec qrgfinder python update.py --configurar-ilg`. Tras descargar y publicar correctamente, se guarda el acceso en texto plano en `data/ilg.json` con permisos 0600. Sirve únicamente html/ y mantén privado el bind. Las variables ILG_USER e ILG_PASS tienen prioridad si ambas están definidas. El actualizador lee la fecha del DBF y rechaza ediciones anteriores a la publicada.

En desarrollo, desde QRGFinder, `.venv/bin/python update.py --ilg` actualiza solo ILG con requests y dbfread instalados. Si tampoco hay credenciales en el bind, pide las credenciales sin guardarlas. Las fechas de más de una semana aparecen en naranja.

El contenedor y `.venv/bin/python server.py` consultan al arrancar y a las 00:00, 06:00, 12:00 y 18:00 UTC. El servidor estático de desarrollo no ejecuta el programador. Para comprobar las cuatro fuentes una vez, usa `.venv/bin/python update.py`.

La primera consulta guarda en `data/fuentes.json` los identificadores HTTP (ETag y Last-Modified) y las huellas SHA-256 de los datos utilizados. Las siguientes consultas solicitan solo los recursos modificados. Si el proveedor devuelve el archivo completo, se compara su contenido. EiBi usa tanto el CSV como el README. Cuando cambia uno se necesitan ambos para procesar la fuente. Solo se normalizan las fuentes modificadas. Si ninguna cambia se conservan intactos el catálogo y las incidencias. Las fechas en la cabecera indican la última incorporación de datos, o la edición del DBF para ILG.

La comprobación de medianoche incluye los cambios de temporada. A comienza el último domingo de marzo y B el último domingo de octubre. Enero y febrero usan la B del año anterior. Cada intento recalcula la temporada. ILG usa una URL estable para la base estándar. Si un proveedor falla, se conserva su última copia. Sin copia local se prueba la temporada anterior de los proveedores estacionales. El siguiente intento programado vuelve a solicitar la vigente.

El encabezado muestra la temporada solicitada cuando corresponde y la fecha UTC de descarga de cada fuente, no la fecha individual de verificación de cada emisión. Los errores salen en los logs y data/incidencias.json contiene valores anómalos fuera de la web. El archivo público se sustituye de forma atómica.

## Formato de las emisiones

| Campo | Convención |
| --- | --- |
| freq, power | kHz con un decimal en pantalla, kW. Un dato ausente se guarda como null. |
| lat, lon | Grados decimales con signo. Sur y oeste negativos. Seis decimales de presentación. |
| source, updated, season | Proveedor, fecha AAAAMMDD y temporada cuando consta. |
| itu, home | País del transmisor según el proveedor, y país de la emisora si EiBi lo distingue. |
| days, start, stop | 1 domingo a 7 sábado, puntos para días inactivos. HHMM UTC con 2400 como fin. |
| day_rule | Excepciones EiBi. Se evalúan fechas como 24Dec, ordinales como 1.Sa y Last7. Las reglas inciertas como irr se conservan en ALL y se excluyen del horario en directo. |
| lang, lang_raw, signal | ISO 639-3 cuando hay equivalencia, und si no se identifica. Se conserva el original. Los modos de señal se distinguen de los idiomas. |
| target, target_raw | CIRAF para HFCC e ILG cuando hay zonas. ITU para países, REG para regiones EiBi, ILG para códigos propios sin CIRAF. No se inventan zonas para AOKI. |
| azi | Tres dígitos en grados o ND cuando se indica explícitamente. |

La tabla muestra los idiomas en minúsculas (som, spa, eng) y los destinos en mayúsculas (EAF). Si solo se conoce la zona CIRAF se muestra su código, por ejemplo 48. Al pasar el ratón por las celdas se pueden consultar los valores originales y la zona disponible. Las señales DATA: de ILG aparecen como data. En Idioma, data las selecciona y !data las excluye. Las demás señales sin idioma aparecen con un guion.

El buscador también consulta los valores originales de idioma y destino. Se conservan las coincidencias de distintos proveedores. La precisión de las posiciones depende del fichero de origen.

## Referencias y pruebas

- [AOKI B26](https://www1.m2.mediacat.ne.jp/binews/us/xz/xzb26.zip) utiliza el TXT detallado del ZIP.
- [EiBi](http://www.eibispace.de/dx/README.TXT) define códigos, días, emplazamientos y vigencia. El servidor utiliza HTTP.
- [HFCC B26](https://new.hfcc.org/data/b26/b26allx2.zip) incluye las tablas de sitios, entidades e idiomas.
- [ILG](https://www.ilgradio.com/structure/intro-fields.html) documenta la base DBF.
- [SIL ISO 639-3](https://iso639-3.sil.org/sites/iso639-3/files/downloads/iso-639-3.tab) proporciona iso.tab.

Con requests y dbfread instalados, ejecutar python3 -m unittest. Para comprobar el buscador con el catálogo publicado, ejecutar node check.cjs. Node no es necesario para servir la web.

## Enlazar el Web-888

La página `/` funciona de forma independiente. La vista `/sdr/` abre el receptor a la izquierda y QRGFinder a la derecha en una sola pestaña. Requiere que el navegador pueda acceder a ambos servicios y que el firmware admita JavaScript personalizado en **Webpage**.

### 1. Indicar a QRGFinder dónde está el receptor

Añade esta variable en el bloque `environment` del servicio existente, conservando las demás variables. Sustituye la dirección de ejemplo por la del **Web-888**, incluido el puerto si lo necesita.

```yaml
services:
  qrgfinder:
    environment:
      WEB888_URL: "http://192.0.2.10:8073"
```

Si usas el Compose de ejemplo, basta con definir `WEB888_URL` en su fichero `.env`. Usa una URL HTTP o HTTPS sin ruta, usuario ni contraseña. La dirección será visible en el navegador. Si el receptor solo admite HTTP, abre también QRGFinder por HTTP en tu red privada para evitar el bloqueo de contenido mixto.

    docker compose pull qrgfinder
    docker compose up -d --no-deps qrgfinder

La dirección guardada en cada navegador tiene prioridad. Para volver al valor del servidor, abre QRGFinder, pulsa **Web-888**, vacía **Dirección del receptor** y pulsa **Guardar**. Si falta la variable, se usa el receptor de `html/config.js` o, en su defecto, `http://web888.local`. Con `python3 -m http.server` se usa la configuración estática.

### 2. Configurar el Web-888 una sola vez

1. Abre QRGFinder en la dirección que vayas a utilizar habitualmente. Pulsa **Web-888 → Configurar la sincronización directa** y copia la línea completa, incluidas las etiquetas `<script>`. La dirección del script debe apuntar a **QRGFinder**.
2. En la administración del receptor, abre **Webpage → Delivery & custom markup**. Busca **Additional HTML/Javascript for HTML `<head>` element**.
3. Guarda una copia del contenido previo. Pega la línea sin borrar otras personalizaciones. Si ya hay una línea de QRGFinder, sustitúyela para evitar duplicados.
4. Coloca el cursor al final del texto y pulsa **Intro**. Recarga la administración para verificar que se guardó. Si el receptor sigue entregando la página antigua, reinicia el servicio Web-888 desde **Control** cuando puedas interrumpir la escucha.

El código carga `web888-bridge.js` desde el servidor de QRGFinder dentro del receptor. Usa únicamente un servidor bajo tu control y una red privada de confianza. Si cambias el protocolo, nombre, IP o puerto de QRGFinder, genera y sustituye la línea. Para desactivar la integración, retírala.

### 3. Elegir la vista y comprobar la sincronización

En QRGFinder pulsa **Web-888** o la flecha **▾** junto al indicador. Selecciona **Lado a lado** o **Ventana independiente** y pulsa **Abrir**. El navegador recuerda la última vista abierta. La dirección directa `/sdr/` siempre abre la vista integrada.

La ventana independiente se abre desde QRGFinder. Permite ventanas emergentes para esta dirección en Safari si lo solicita. Mantén abierta la página que lanzó el receptor. Las dos vistas usan el mismo código de Webpage para un mismo origen de QRGFinder.

Abre `/sdr/` desde esa misma dirección. Por ejemplo, si QRGFinder está en `http://192.0.2.20:8083/`, abre `http://192.0.2.20:8083/sdr/`. Comprueba que aparece **Sincronizado Web-888** con la frecuencia y el modo. Al mover el dial del Web-888, QRGFinder limpia los filtros de la consulta anterior, incluida la hora manual y la distancia, y busca la nueva frecuencia. Conserva la tolerancia, las fuentes activas, el modo de coincidencia, los minutos y el locator. Al hacer doble clic en una fila se sintoniza esa frecuencia conservando la búsqueda y la página. Al conectar o reanudar también se conserva la búsqueda. En todos los casos se resaltan en verde las filas que coinciden con la sintonía con precisión de 1 Hz. Pulsa el indicador para pausar o reanudar.

- **Sin enlace**. Comprueba que el panel o la ventana carga el receptor correcto, que `/web888-bridge.js` responde en el servidor QRGFinder y que el código guardado en Webpage contiene el mismo origen que la barra de direcciones.
- **Sin frecuencia**. Comprueba que el receptor ha iniciado la escucha y tiene un canal disponible.
- Si funciona en un navegador y en otro no, revisa la dirección guardada en cada navegador y la configuración predeterminada en `/runtime.js`.

Para probar la comunicación sin hardware, ejecuta `node check-web888.cjs`.
