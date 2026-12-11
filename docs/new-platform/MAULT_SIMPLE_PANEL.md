# Mault: lectura completa y muestra de tres cartas

## Confirmacion unica en Mault — 11/12/2026

Issue #43, base 54c470d, Codex, rama codex/mault-approved-manual-import.
Nuevo boton manual para traer, verificar e ingresar hasta tres copias nuevas
aprobadas en Mault, sin seleccion ni confirmacion fisica repetida en UT.
Requiere las preferencias existentes requireReviewed y acceptRecordedCondition;
se guardan una vez por cuenta. El boton no guarda configuracion ni activa autoImport.
Lee todas las paginas; excluye baseline, ingresadas y pendientes de aprobacion.
Mas de tres elegibles detiene la prueba sin elegir un subconjunto silencioso.
Usa priced/preview y priced/apply del contrato integrado en PR #71 (cc8de32).
La politica guardada acredita la condicion y aprobacion de Mault; no se pide
volver a seleccionar ni confirmar cartas. Crea fichas si hace falta y calcula
el precio al ingresar con las reglas existentes de UT, solo para items del lote.
Sin cotizacion exacta o imagen acreditada no carga ninguna copia; muestra motivos.
Conserva importes acordados en ordenes, reservas e imagenes manuales. No usa el
precio fijo Mault ni congela el precio anterior. Sin reintentos POST automaticos.
Historico individual queda plegado y conserva su comportamiento anterior.
Sin migraciones ni cambios de politica de otros negocios. Implementacion en
PR #70, pendiente de integracion/publicacion; no confundir con el contrato online.

## Conciliacion del listado actual — 11/12/2026

Issue #43, base 325f436, Codex, rama codex/mault-source-reconciliation.
`/read` consulta todas las paginas sin `since`; una respuesta incremental vacia
no acredita que Mault este vacio. El checkpoint completo usa `next_page` existente
con IDs vistos y paginas visitadas. Tras cinco minutos sin avanzar reinicia el
recorrido; una falla conserva el avance y no retira copias por ausencia.
Solo al completar se marca `source_missing` en las ausentes y se ocultan en
listado, totales y cola. No se borran filas, recibos ni imagenes; al reaparecer
el mismo ID se conserva su ingreso previo y no vuelve a sumarse. La verificacion
de una imagen iniciada antes no puede quitar esa marca despues del cierre.
No cambia stock, reservas, precios, configuracion ni importacion automatica.
El proveedor no promete una instantanea entre paginas: cambios durante un
recorrido pueden requerir otra lectura; cada ingreso sigue reconsultando la copia.
Sin migraciones ni cambios de DTO o endpoints. Pruebas y release en el PR.

## Seccion MAULT — 09/12/2026

Usuario solicita gestion propia y textos orientados a comenzar a cargar stock.
Issue #43, sin OP, base main/produccion 77e9ade. Responsable Codex, rama
codex/mault-workspace, mismo worktree. Alcance solo frontend: routing, menu,
mault-panel y sus estilos; prueba existente de rutas y rewrite estatico en
vercel.json para permitir enlaces directos. Sin API/DTO/migraciones.

Ruta administrativa /admin/mault, boton MAULT visible para administradores en
el menu principal, con recarga/enlace directo/atras/adelante. Configuracion
general conserva un enlace a la seccion; no monta Mault ni consulta sus datos.
Entrar en MAULT no carga stock/ventas/claims/catalogos de mantenimiento. El
refresco del encabezado actualiza el panel, conservando el bloqueo de acciones.
El polling/foco actualiza estado y listado sin borrar borradores, vista previa ni
confirmaciones. Una identidad remota distinta revoca la confirmacion manual de
imagen. Descartar cambios es una accion explicita.
Roles ajenos a admin no montan el panel; backend mantiene su autorizacion.

Tres apartados: Cargar stock, Cartas y estados, Conexion y colecciones. El
listado tiene scroll interno y paginacion completa; los filtros/totales siguen
siendo globales. Se explica que estar en Mault no significa estar en stock;
Ya estaban en Mault corresponde a baseline, sin ingreso automatico del historico.
Se explica el limite vigente de tres copias por carga y que requieren ficha y
precio existentes. Cada bloqueo de la revision indica el siguiente paso.
La vista previa mantiene fingerprint/item esperado y confirmacion explicita.
Cambiar seleccion revoca la confirmacion de condicion y la vista previa.

Las opciones de autoImport y precio inicial quedan en un desplegable avanzado;
no cambian por navegar, refrescar, traer listado ni revisar. Los valores guardados
se conservan al guardar otras opciones. No se activa worker, no se cambian precios
reales ni se ingresan cartas como QA. Las secciones inferiores describen el
contrato y la implementacion previa, ahora disponibles dentro de MAULT.

Issue #43, sin OP. Solicitado el 05/12/2026. Base main/produccion 40e56b7.
Responsable Codex en worktree claim-exports-labels, rama codex/mault-simple-panel.
Alcance: panel Mault, helpers de muestra/lectura y rutas privadas Mault.
Excluidos: activar autoImport, workers, precios nuevos, reset e importacion real
como QA. No modificar claims, ordenes, migraciones ni otras configuraciones.

Contrato primero; implementacion dependiente en PR posterior.

- POST /integrations/mault/read: una pagina con checkpoint reanudable. Devuelve
  MaultReadPageResult. Nunca prepara/ingresa copias ni asocia referencias. El
  cliente recorre hasta more=false, con progreso, detencion y reintento explicito.
  No reintenta automaticamente solicitudes con resultado desconocido.
- POST /integrations/mault/sample: copyIds (1 a 3 IDs distintos) y
  conditionConfirmed (boolean). Reconsulta las copias, verifica politicas e imagen
  y devuelve MaultSamplePreview. Escribe solo metadata de revision en Mault.
  Muestra coincidencia exacta en inventario central, cantidades antes/despues y
  precios actuales. Sin coincidencia unica o sin precio existente, queda bloqueada.
  El historico se puede verificar sin autorizar su ingreso.
- POST /integrations/mault/sample/apply: mismos campos y confirmNotCounted=true.
  Tambien exige expected: copyId, fingerprint de la identidad mostrada e
  inventoryItemId por cada linea de la vista previa. Un cambio de identidad
  fuente o de item coincidente rechaza el lote, incluso si otro lector ya lo
  registro; se compara fuente antes de stage e identidad/item bajo locks.
  Confirma que las copias seleccionadas aun no estan contabilizadas, incluido el
  historico. Maximo tres, autoImport debe estar apagado y se exige lectura inicial
  completa. Se revalida identidad/imagen/precio bajo los locks existentes; solo
  suma copias a items existentes y preserva la fila de precio completa. El lote
  es transaccional e idempotente. Nunca usa newItemPriceArs para esta muestra.

Todas las rutas requieren administrador, negocio derivado de sesion y clave
Mault vinculada a ese negocio. La lectura puede funcionar con autoImport activo
sin ejecutar importaciones; muestra y confirmacion se bloquean en ese caso.
Las rutas previas conservan su contrato y comportamiento.

UI: un boton Leer todo Mault, progreso por paginas/copias, detener al terminar
la pagina actual y reanudar desde checkpoint. Maximo tres seleccionadas, vista
previa explicita y confirmacion separada para sumar stock. Configuracion tecnica
en desplegable; no se cambia autoImport ni se asigna precio por estos botones.

Aceptacion: paginacion completa, fallos/reanudacion/doble clic/desmontaje; muestra
de historico sin stock, precios ni movimientos cambiados, scopes negativos,
identidades distintas/ambiguas, tres copias del mismo item acumuladas, confirmacion
repetida/concurrente sin duplicar, rechazo si autoImport se activa o cambia la
identidad. QA sintetico PGlite nuevo y Chrome en cinco anchos, sin QA productivo.
Publicacion sujeta a CI y revision cruzada; produccion se acredita por SHA.
