# Mault: lectura completa y muestra de tres cartas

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
