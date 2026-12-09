# NPS Fudo y Deli

Encuesta NPS para el modal de Userpilot: puntaje, comentario con medidor de calidad, repregunta si aplica y pedido de reseña a promotores. Reemplaza a los Tally por producto: se pregunta por Fudo (o por Deli), y las estructuras de motivo y submotivo de los Tally se usan solo para la repregunta.

## Cómo funciona

1. **Puntaje** de 0 a 10.
2. **Comentario.** El medidor va de ámbar a amarillo-verdoso y a verde según largo y cantidad de oraciones. No bloquea el envío.
3. **Repregunta (solo si aplica).** Claude lee el comentario e infiere el motivo. Si la confianza es 0,70 o más, se muestran los submotivos de ese motivo, ordenados por relevancia, más "Otro aspecto:" y "No es sobre esto". Con baja confianza no se muestra nada.
4. **Gracias.** Los promotores (9 y 10) reciben el pedido de reseña en G2 y Capterra (Fudo) o en Google (Deli, hasta que exista una ficha en G2 o Capterra).

### Productos de la cuenta y comentarios ambiguos

El servidor busca el `account_id` en la pestaña **Cuentas** de la hoja (columnas `account_id`, `usa_fp`, `usa_td`, `usa_apps`; vacío = desconocido) y se lo da al clasificador como contexto. Sin credenciales de Google usa `data/accounts.json`. Si la cuenta no está, el clasificador se guía solo por el texto.

Si el comentario habla de un tema que existe en varios productos del cliente y no dice cuál (por ejemplo "la comisión sigue siendo alta" con Fudo Pagos y Tu Delivery), la página muestra primero "¿A cuál de estas cosas te refieres?" con 2 o 3 opciones y, después, los submotivos del tema elegido. "Ninguna de estas" va directo al cierre. En la hoja, la pestaña Eventos guarda el paso `choose` y la pestaña Respuestas muestra el "Tema final".

Lo que el cliente nunca ve: si necesita contacto, si hay oportunidad de venta y el motivo inferido con su confianza. Eso solo se guarda en la hoja.

## Archivos

| Archivo | Qué hace |
|---|---|
| `public/` | La página (HTML, CSS, JS sin dependencias). |
| `api/classify.js` | Recibe el comentario, llama a Claude, guarda y devuelve solo la repregunta. |
| `api/event.js` | Guarda el puntaje, la respuesta a la repregunta y el clic en reseñas. |
| `api/config.js` | Textos de la marca, idioma y enlaces de reseña. |
| `lib/config.js` | Umbral de confianza, modelo y enlaces de reseña. |
| `lib/taxonomy.json` | Motivos y submotivos. Generado desde los Tally con `scripts/build-taxonomy.js`. |
| `lib/classify.js` | Prompt a Claude y validación de la respuesta. |
| `lib/storage.js`, `lib/sheets.js` | Registro en Google Sheets (o en `data/events.jsonl` en desarrollo). |

## Probarlo en local

```powershell
node dev-server.js
```

Abrir `http://localhost:3000/?brand=fudo&account_id=12345` (o `brand=deli`). Sin `ANTHROPIC_API_KEY` usa un clasificador simple por palabras, solo para desarrollo. Los eventos quedan en `data/events.jsonl`.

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
| `APPS_SCRIPT_URL` | URL `/exec` de la aplicación web de Apps Script (acceso "Cualquier persona"). Es la vía en uso. |
| `APPS_SCRIPT_SECRET` | Clave secreta del script (la misma que está dentro del código del script). |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Alternativa sin Apps Script: JSON de una cuenta de servicio de Google (en una sola línea). Requiere `SHEET_ID`. |
| `SHEET_ID` | `1IeLQSG34bfn4KrCSS04Db3EGZWUDtqr-kUxRAVAPipg` (hoja de prueba, en la unidad compartida de CX). Solo con cuenta de servicio. |
| `SHEET_TAB` | Pestaña de eventos. Por defecto `Eventos`. |
| `CONFIDENCE_MIN` | Confianza mínima para repreguntar. Por defecto `0.7`. |
| `CLASSIFIER_MODEL` | Por defecto `claude-haiku-5-5`. |
| `PREVIEW_KEY` | Habilita `preview.html` en Vercel. Sin esta variable el modo preview queda apagado en producción (en local siempre funciona). |

### Cómo llega la respuesta a la hoja

Por Apps Script: `apps-script/Code.gs.template` es el código (con `__SECRET__` por reemplazar) que va en Extensiones > Apps Script de la hoja, desplegado como aplicación web (ejecutar como el dueño, acceso "Cualquier persona"). Solo acepta pedidos con la clave secreta y solo agrega filas o lee una pestaña. Si se cambia el código, hay que desplegar una **nueva versión** (Administrar implementaciones > editar) para que la URL siga igual. Los textos se guardan como texto, así que un comentario que empiece con "=" nunca corre como fórmula.

Con cuenta de servicio (alternativa): la hoja tiene que estar compartida como editor con su correo.

## Bloque HTML para Userpilot

Reemplaza el iframe de Tally. Usa las mismas variables que ya funcionan. Para Deli, `brand=deli`.

```html
<div class="modal-body nps-wrap">
  <iframe id="nps-frame" title="NPS"
    src="https://nps-fudo.vercel.app/?brand=fudo&account_id={__company__id}&email={email}&rol={role}"
    width="100%" height="320" frameborder="0"></iframe>
</div>
<script>
  window.addEventListener('message', function (e) {
    var f = document.getElementById('nps-frame');
    if (f && e.source === f.contentWindow && e.data && e.data.type === 'nps-height') f.style.height = e.data.height + 'px';
  });
</script>
```

## Simulación con respuestas reales

`scripts/simulate-prepare.js` toma una muestra de comentarios 26Q3 y arma lo que vería el clasificador (puntaje, comentario y país, nunca el motivo que el cliente marcó). `scripts/simulate-score.js` compara lo que infirió contra lo que el cliente declaró en el Tally. Los datos y los resultados contienen comentarios de clientes: se guardan fuera de esta carpeta.

Primera corrida (2026-12-02, 100 comentarios, 20 por cuestionario, clasificados por Haiku siguiendo el mismo prompt): ver el resumen en la conversación. Conviene repetirla con la API real y una muestra mayor.

## Pendiente

- Ticket en Intercom (uno por cuenta y por equipo) cuando haya necesidad de contacto u oportunidad de venta. El gancho está en `lib/handlers.js` (`classifyHandler`).
- Fichas de Deli en G2 y Capterra: hoy no existen. Cuando existan, se cambia `reviews` de `deli` en `lib/config.js`.
- Para Fudo, la URL de Capterra es única (`lang=es`). Si se quiere un enlace por país, se agrega en `lib/config.js`.
