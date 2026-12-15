# NPS Fudo y Deli

Encuesta NPS para el modal de Userpilot: puntaje, comentario con medidor de calidad, **una sola repregunta** sobre el aspecto a mejorar y pedido de reseña a promotores. Reemplaza a los Tally por producto: se pregunta por Fudo (o por Deli), y los motivos y submotivos de los Tally se usan solo para la repregunta.

Se usa por primera vez en la primera semana de enero de 2027 (mide 26Q4), con una muestra de ~6.000 cuentas y ~20% de respuesta esperada (~1.200 respuestas). Hasta entonces se prueba con cuentas de prueba del equipo, que están en la pestaña Cuentas de la hoja.

## Cómo funciona

1. **Puntaje** de 0 a 10. Al tocarlo pasa solo al paso siguiente.
2. **Comentario**, con medidor de calidad (ámbar → amarillo-verdoso → verde según largo y oraciones). No bloquea el envío, y hay botón **Volver** para cambiar el puntaje (el comentario escrito se conserva; en la hoja vale el último puntaje).
3. **Repregunta (solo si aplica).** Claude lee el comentario e infiere de 0 a 3 temas con una confianza. Con confianza **≥ 0,7** se muestra una única pantalla de submotivos:
   - **Un tema:** todos sus submotivos, los más relevantes primero y en orden aleatorio, para elegir **uno** ("¿Cuál es el principal aspecto que podemos mejorar?").
   - **Varios temas:** los **5 submotivos más probables entre todos**, mezclados, con casillas para elegir más de uno.
   - Siempre "Otro aspecto:" al final, con texto obligatorio si se elige.
   - Con baja confianza no se muestra nada y se pasa al cierre.
4. **Gracias.** Los promotores (9 y 10) reciben **un solo** enlace de reseña: Fudo = G2; Deli = Google (todavía no existe ficha de Deli en G2). Si se cargan varios sitios en `reviews`, se elige uno al azar.

Mientras la persona escribe y hace una pausa de 1,2 s, la página manda el comentario a clasificar **sin guardarlo** (`preview`, máximo 3 veces por visita y con 3 palabras o más). El servidor guarda ese resultado 3 minutos, así que al apretar "Enviar" la repregunta aparece en ~0,4 s en vez de ~1,1 s. Si no hay resultado listo, simplemente tarda lo de siempre.

### Contexto de la cuenta
El servidor busca el `account_id` en la pestaña **Cuentas** y se lo da al clasificador (productos que usa, plan, módulos, país). Si la cuenta no está, el clasificador se guía solo por el texto. El país de la base manda sobre el que se adivina por IP (cambia algunas listas de opciones, por ejemplo comisiones de Fudo Pagos por país).

### Marcas internas y cola de revisión (el cliente nunca las ve)
Cada comentario se evalúa con dos marcas, con criterio generoso porque **una persona revisa todo** (el ticket es solo una tarea interna):

- **Soporte:** problema sin resolver, o dice que no consiguió ayuda.
- **Comercial** (Engagement del país): dice que se va, pregunta por una funcionalidad de un módulo o plan que no tiene, o quiere abrir otro local. Tipos: `Se va`, `Funcionalidad que no tiene`, `Nuevo local`.

Aplican a cualquier puntaje. Un comentario puede disparar las dos. Cada marca agrega una fila a la pestaña **Acciones** (una fila por equipo y respuesta), donde el equipo completa a mano **Revisión** (Crear / Descartar), **Ticket** y **Notas**. **No se crea ningún ticket automáticamente**; la integración con Intercom viene después de revisar a mano el primer ciclo. Quien abandona después del puntaje y antes del comentario no genera ninguna fila.

## Dónde vive cada pieza

| Pieza | Dónde | Notas |
|---|---|---|
| Código | Este repositorio (GitHub) | |
| Hosting y variables | Vercel, proyecto `nps-fudo`, equipo `cx-fudo` | https://nps-fudo.vercel.app . Las claves viven acá, no en el código. |
| Hoja de datos | Google Sheet "NPS Fudo y Deli" (hoy la versión de prueba), en la unidad compartida de CX | El equipo comparte el enlace. |
| Puente a la hoja | Apps Script dentro de la hoja (Extensiones > Apps Script) | Plantilla en `apps-script/Code.gs.template`. La clave real solo está en el script y en Vercel. |
| Modal | Flow de la encuesta en Userpilot | El HTML y el JS están en Userpilot (ver abajo), no en este repositorio. |
| Clasificador | API de Anthropic, modelo `claude-haiku-5-5` | Clave en `ANTHROPIC_API_KEY` (Vercel). |

### Pestañas de la hoja
- **Eventos:** registro, una fila por paso de cada respuesta (`score`, `comment`, `followup`, `review_shown`, `review_click`). **Solo se agrega al final**: no insertar ni borrar filas en el medio de una campaña. Columnas en `lib/storage.js` (`COLUMNS`).
- **Respuestas:** una fila por respuesta, armada con fórmulas desde Eventos (separador `;`, configuración regional es_ES). Para el puntaje y el segmento vale el último. Varios submotivos elegidos van separados por `|`.
  - Columnas de análisis (AB a AL), para leer la ola como las anteriores en el tablero NPS · Fudo/Deli: temas positivos, negativos e inferidos (ids); sobre qué fue la repregunta; **Ola** (por la fecha, p. ej. 26Q4); **Tipo de respuesta** (Completa = comentario con al menos un tema detectado; Parcial = solo nota o comentario sin tema); **Única por cuenta** (una respuesta por cuenta y ola: la primera completa, o la primera si no hay completas; supone filas en orden de llegada); Valora / Le molesta o le falta / Todos los temas, como "Producto · Motivo del tablero"; Sugerencia (la idea de quien pidió una función).
  - Hay una sola nota sobre Fudo en general: para Fudo Pagos, Tu Delivery y Delivery Apps hay menciones y NPS de quienes los mencionan, no un NPS de producto comparable con 26Q3.
- **Temas:** una fila por respuesta y tema (positivos y negativos; si una respuesta vieja no los tiene, los inferidos como "Sin polaridad"), con producto, motivo del tablero y si se repreguntó por ese tema. De acá salen el % de menciones y el NPS de quienes mencionan cada motivo, sin perder ningún tema.
- **Motivos:** tabla tema → producto y motivo del tablero, generada con `node scripts/motivos-tablero.js`. Si cambia la taxonomía, regenerarla y actualizar la fórmula de A1.
- **Columnas nuevas en Eventos:** si el código suma una columna a `COLUMNS`, agregarla primero en Eventos (fila 1, al final). Con menos columnas que la fila, el Apps Script falla al escribir.
- **Acciones:** cola de revisión de Soporte y Comercial (ver arriba). Las columnas L a N son manuales; la L tiene un menú Crear/Descartar. Las cuentas repetidas por equipo se resaltan.
- **Cuentas:** la base de la muestra. Se lee **por nombre de columna** (en cualquier orden): `account_id`, `pais` (`AR` o `Argentina`), `plan`, `modulos` (texto), `usa_fp`, `usa_td`, `usa_apps` (TRUE / FALSE; vacío = desconocido). Se guarda 10 minutos en memoria.

Límites de filas ya ampliados: Eventos 20.000, Cuentas 10.000, Respuestas 4.000, Acciones 5.000. Si se llenan, el guardado empieza a fallar.

## Archivos

| Archivo | Qué hace |
|---|---|
| `public/` | La página (HTML, CSS y JS sin dependencias). Los textos en español y portugués están al principio de `public/app.js`. |
| `api/classify.js` | `POST`: recibe el comentario, clasifica, guarda y devuelve solo la repregunta. `GET`: calienta el servidor y la base de cuentas al abrir la página. |
| `api/event.js` | Guarda el puntaje, la respuesta a la repregunta y los eventos de reseña. |
| `api/config.js` | Marca, idioma y enlaces de reseña para la página. |
| `api/taxonomy.js` | Lista pública de motivos y submotivos (los mismos que ve el cliente); la usa la página de preview para traducir los Tally. |
| `public/preview*.{html,css,js}` | Página de pruebas (ver "Preview"): casos, casos borde, agente usuario e importación de Tally. |
| `lib/handlers.js` | Lógica de los pedidos (compartida con el servidor local), caché de clasificación y cola de Acciones. |
| `lib/classify.js` | Prompt a Claude (instrucciones por marca), reglas de las marcas y validación de la respuesta. |
| `lib/taxonomy.json` | Motivos y submotivos de Fudo y Deli, con listas para promotores y detractores (algunas por país). |
| `lib/accounts.js` | Lectura de la base de cuentas. |
| `lib/config.js` | Umbral de confianza, modelo y enlaces de reseña. |
| `lib/storage.js`, `lib/sheets.js` | Escritura en la hoja (Apps Script o cuenta de servicio); en desarrollo, en `data/*.jsonl`. |
| `apps-script/Code.gs.template` | Código del puente. |
| `scripts/` | Generación de la taxonomía (`build-taxonomy.js`, `add-deli-delivery.js`), simulación con respuestas reales y utilidades. |

## Probarlo en local

```powershell
node dev-server.js
```

Abrir `http://localhost:3000/?brand=fudo&account_id=12345` (o `brand=deli`). Las cuentas de ejemplo están en `data/accounts.json`. Sin `ANTHROPIC_API_KEY` usa un clasificador simple por palabras, solo para desarrollo. Las claves se leen de las variables de entorno, de `.env` en la carpeta o de `.nps-fudo.env` en la carpeta personal (o del archivo que indique `ENV_FILE`). Sin credenciales de la hoja, los eventos quedan en `data/events.jsonl` y las acciones en `data/actions.jsonl` (ignorados por git).

## Preview: probar todas las opciones como un cliente

`http://localhost:3000/preview.html` (o `https://nps-fudo.vercel.app/preview.html`). La encuesta real corre dentro de un marco, igual que en el modal de Userpilot, pero **nada se guarda en la hoja**.

- **Panel izquierdo:** marca, país, rol, sitio de reseña (al azar o fijo, para revisar cada enlace) y la cuenta: productos simulados (Fudo Pagos, Tu Delivery, Delivery Apps, plan y módulos), un `account_id` de la base real o una cuenta desconocida. Cada cambio reinicia la encuesta.
- **Casos de prueba:** comentarios que recorren cada rama (ambigüedad entre productos, un motivo, varios, flags de Soporte y Comercial, comentario vago, intento de inyección). Se cargan con un clic en el paso del comentario.
- **Correr todos los casos:** manda cada caso al servidor con su propio puntaje y cuenta, de a tres a la vez, y muestra una tabla con lo esperado, lo obtenido y qué falló. Incluye un filtro "Solo los que fallan" y un botón "Copiar resultados" para pasarle el resumen a otra persona. Los casos y lo que se espera de cada uno están en `public/preview-cases.js`: para sumar uno, se copia uno existente y se cambia.
- **🤖 Agente usuario:** maneja la encuesta real en tres marcos a la vez, como lo haría un cliente. Hay seis tipos de usuario: normal, indeciso (cambia el puntaje y vuelve atrás), pausado (escribe de a partes y dispara la precarga), "Otro aspecto", ansioso (doble clic en Enviar) y el que cambia de opción. Después de cada respuesta revisa por separado:
  - **Flujo:** pantallas, botones habilitados o no, un solo envío del comentario, el puntaje final registrado, elección única o múltiple según la cantidad de motivos, la selección y el "Otro aspecto" registrados, la reseña solo para promotores y registrada, idioma, errores de JavaScript, que el HTML de un comentario nunca se ejecute, y la coherencia entre lo que vio el cliente y lo que dijo el servidor.
  - **Clasificación:** contra lo esperado de cada caso.

  Tiene dos fuentes:
  - **Casos borde** (`public/preview-edge.js`): 108 casos, entre ellos ambigüedad por producto con cada combinación de cuenta, regionalismos, sarcasmo, errores de tipeo, mayúsculas, emojis, inyecciones, HTML, textos muy largos, comentarios vacíos y Deli en portugués.
  - **Comentarios reales:** uno o varios exports de Tally del NPS (Submissions → Download CSV). El motivo y submotivo que marcó el cliente se traducen a temas (`public/preview-import.js`) y la tabla muestra si el clasificador **coincide con el cliente**. Los archivos se leen solo en el navegador: no se suben ni se guardan, y `.gitignore` y `.vercelignore` excluyen `*Submissions*.csv` y `*.xlsx`.

  Para comprobar que el agente detecta fallas se rompió a propósito el registro de la repregunta: marcó las 36 respuestas que la tenían.
- **Vista escritorio o mobile** (375 px).
- **Panel derecho, "Qué pasa por detrás":** por qué se mostró o no la repregunta (confianza contra umbral), motivos inferidos, opciones en orden de relevancia, flags con su razón, tareas que se crearían en Acciones, el prompt y la respuesta cruda del modelo, y cada fila que se habría guardado.

En local funciona siempre. En Vercel exige la variable `PREVIEW_KEY` y la misma clave en el panel ("Clave de preview"); sin ella el servidor rechaza el modo preview, así nadie de afuera puede usarlo para ver lo interno.

## Variables de entorno

| Variable | Para qué |
|---|---|
| `ANTHROPIC_API_KEY` | Clasificar el comentario con Claude. |
| `STORAGE_KV_REST_API_URL`, `STORAGE_KV_REST_API_TOKEN` | Upstash (la misma base que fudo-cx360-backend, conectada desde Vercel → Storage). Con estas variables, cada fila va primero a una cola y `api/flush` la pasa a la planilla por lotes cada minuto; la pestaña Cuentas también se copia ahí cada 10 minutos. Sin ellas, se escribe directo en la planilla como antes. |
| `CRON_SECRET` | Opcional. Si está, solo el cron de Vercel puede correr `api/flush`. |
| `USERPILOT_API_KEY` | Avisar a Userpilot que la cuenta ya respondió (propiedades de compañía `nps_respondida_ola` y `nps_respondida_fecha`). Sin clave no se avisa. |
| `USERPILOT_ENDPOINT` | Opcional. Por defecto `https://analytex.userpilot.io`. |
| `APPS_SCRIPT_URL` | URL `/exec` de la aplicación web de Apps Script (acceso "Cualquier persona"). Es la vía en uso. |
| `APPS_SCRIPT_SECRET` | Clave secreta del script (la misma que está dentro de su código). |
| `GOOGLE_SERVICE_ACCOUNT_JSON`, `SHEET_ID` | Alternativa sin Apps Script (cuenta de servicio de Google). Hoy no se usa. |
| `SHEET_TAB` | Pestaña de eventos. Por defecto `Eventos`. |
| `ACTIONS_TAB` | Pestaña de la cola de revisión. Por defecto `Acciones`. |
| `ACCOUNTS_TAB` | Pestaña de la base de cuentas. Por defecto `Cuentas`. |
| `CONFIDENCE_MIN` | Confianza mínima para repreguntar. Por defecto `0.7`. |
| `CLASSIFIER_MODEL` | Por defecto `claude-haiku-5-5`. |
| `CLASSIFY_TIMEOUT_MS` | Tiempo máximo de la llamada a Claude. Por defecto `8000`. |
| `PREVIEW_KEY` | Habilita `preview.html` en Vercel. Sin esta variable el modo preview queda apagado en producción (en local siempre funciona). |

### Apps Script
El código va en Extensiones > Apps Script de la hoja (reemplazando `__SECRET__`), desplegado como aplicación web: ejecutar **como el dueño** y acceso **"Cualquier persona"** (con restricción de dominio da error 401). Solo acepta pedidos con la clave y solo sabe agregar filas, escribir encabezados y leer un rango. Si se cambia el código hay que desplegar una **nueva versión** (Implementar > Administrar implementaciones > editar) para que la URL siga igual. Los textos se guardan como texto (apóstrofe inicial), así que un comentario que empiece con `=` nunca corre como fórmula. Conviene que lo despliegue una cuenta estable.

## Desplegar

```powershell
npx.cmd vercel deploy --prod
```

La carpeta tiene que estar vinculada al proyecto (`npx.cmd vercel link`, proyecto `nps-fudo`). En Windows usar `npx.cmd` (PowerShell bloquea `npx.ps1`). Al cargar una variable desde PowerShell con una tubería se agrega una marca invisible (BOM) que rompe la clave: cargarla desde bash o desde el panel de Vercel. Conectar el repositorio a Vercel haría que cada cambio en `main` se despliegue solo (no está hecho).

## Cómo cambiar cosas
- **Motivos y submotivos:** `lib/taxonomy.json`. Cada motivo tiene `promoter` y `detractor` (lista, o un objeto por países). `scripts/build-taxonomy.js` lo generó desde los Tally; `scripts/add-deli-delivery.js` parchó Deli (Delivery Apps y Seu Delivery Próprio = *loja online*, incluido en el plan y sin cobro; sin Fudo Pagos). El clasificador ve los motivos tal cual están en este archivo.
- **Criterio del clasificador y de las marcas:** `lib/classify.js` (`BASE`, `ROUTING_FUDO`, `ROUTING_DELI`). Probar siempre con comentarios reales antes de desplegar.
- **Umbral de repregunta, modelo, enlaces de reseña:** `lib/config.js` o las variables de entorno.
- **Textos de la encuesta:** `TEXT` al principio de `public/app.js` (español y portugués).

## Modal en Userpilot

Cuando alguien llega al paso del comentario (lo escriba o lo omita), el servidor marca su compañía en Userpilot con `nps_respondida_ola` = la ola de la respuesta (p. ej. `26Q4`). En la audiencia del flujo, excluir las compañías donde `nps_respondida_ola` sea la ola en curso: así no se le vuelve a mostrar a nadie de esa cuenta. La ola siguiente no hay que tocar nada más que ese valor.


El flow se arma con el builder (hace falta la extensión de Chrome). En la sección HTML, pestaña **HTML**:

```html
<div class="modal-body nps-wrap">
  <iframe id="nps-frame" title="NPS"
    src="https://nps-fudo.vercel.app/?account_id={__company__id}&email={email}&rol={role}"
    width="100%" height="320" frameborder="0"></iframe>
</div>
```

Pestaña **JS** (con las etiquetas `<script>`, y sin `&&`: el editor lo escapa), para que el alto del modal se ajuste solo:

```html
<script>window.addEventListener('message', function (e) { var f = document.getElementById('nps-frame'); if (!f) return; if (e.source !== f.contentWindow) return; if (!e.data || e.data.type !== 'nps-height') return; f.style.height = e.data.height + 'px'; });</script>
```

Un solo flow sirve para **Fudo y Deli**: sin `brand` en el `src` (o con `brand=auto`), la encuesta mira en qué página está metida. Si es `app.deli.com.br` sale Deli en portugués; si no, Fudo en español. Con `brand=fudo` o `brand=deli` en el `src` se fuerza una marca.

- La audiencia se arma con la regla de ID de usuario / cuenta de la muestra. Un flow en borrador no se muestra.
- Para probar sin esperar el disparo se usa el enlace permanente `https://app-v2.fu.do/app/?userpilot=<base64 de "experience:<token>">`. Si no aparece, puede ser el límite de frecuencia (*throttling*) de Userpilot.
- Se presenta al usuario admin; apenas entra una respuesta de una cuenta, no debe volver a mostrarse a ningún admin de esa cuenta (ver Pendiente).

## Simulación con respuestas reales

`scripts/simulate-prepare.js` toma una muestra de comentarios 26Q3 y arma lo que vería el clasificador (puntaje, comentario y país, nunca el motivo que el cliente marcó). `scripts/simulate-score.js` compara lo que infirió contra lo que el cliente declaró en el Tally. Los datos y resultados contienen comentarios de clientes: se guardan **fuera** de esta carpeta.

## Pendiente antes de enero
- **Una respuesta por cuenta:** al entrar el puntaje, escribir una propiedad de cuenta en Userpilot (API, necesita token) y excluirla en la audiencia. Hoy no está hecho.
- **Base real en `Cuentas`:** ~6.000 cuentas con `pais`, `plan`, `modulos`, `usa_fp`, `usa_td`, `usa_apps`. Para la marca "funcionalidad que no tiene", `plan` y `modulos` deben traer los nombres reales.
- **Limitar el uso del endpoint público** `/api/classify` (cada llamada a Claude cuesta, y las de `preview` suman).
- **Intercom:** crear la tarea desde las filas de Acciones marcadas "Crear" (una por cuenta y equipo). Faltan el tipo de ticket y el responsable por equipo y país.
- **Limpiar las filas de prueba** de Eventos, Acciones y Cuentas (respuestas con `timing-*`, `len-*`, `post-*`, `warm-check-*`, `limit*-test-*`, `accion-test-*` y las de las pruebas del equipo).
- **Flow de Deli** y prueba completa en portugués; despublicar o cambiar la frecuencia del flow de pruebas (hoy "cada vez", solo para pruebas).
- **Apps Script** desplegado por una cuenta estable.
- Deli: ficha en G2 (hoy no existe; cuando exista, cambiar `reviews` de `deli` en `lib/config.js`).

## Volumen: cola en Upstash

La planilla acepta una escritura por vez (el Apps Script toma un turno), así que miles de clientes respondiendo juntos perderían filas.
Por eso, con Upstash conectado:

- Cada fila (Eventos y Acciones) se agrega a una lista en Upstash: `nps:<entorno>:q:<pestaña>`. Tarda milisegundos y no depende de la planilla.
- `api/flush` corre cada minuto (cron en `vercel.json`, solo en producción): saca hasta 200 filas por vez y las agrega a la planilla
  en una sola escritura, en el mismo orden en que llegaron. Una fila sale de la cola recién cuando la planilla la aceptó; si falla, se
  reintenta al minuto siguiente.
- La misma tarea copia la pestaña Cuentas a Upstash cada 10 minutos (`nps:<entorno>:accounts`). Cada encuesta busca su cuenta ahí, sin
  leer la planilla.
- Todas las claves empiezan con `nps:`, así que no chocan con las de CX360. Producción, preview y desarrollo usan claves separadas.
- Las filas llegan a la planilla con hasta un minuto de demora.
- En una preview no hay planilla: `/api/flush` muestra cuántas filas hay en cola, y `/api/flush?drop=1` las borra.

Prueba (15-dic-2026): 2.000 respuestas simuladas en paralelo quedaron en cola en menos de 0,1 s y pasaron a una planilla simulada (300 ms
por escritura) en 12 escrituras, en orden y sin pérdidas, también cuando una escritura falla. En la preview, con Upstash real, 120
respuestas simultáneas quedaron todas en la cola.
