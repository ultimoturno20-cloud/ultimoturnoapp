# Reinicio del stock disponible conservando paquetes

Fecha: 2026-12-10. Responsable: Codex. Sin OP (pedido operativo independiente).
Issue #57. Base: origin/main y produccion a404dec; rama codex/available-stock-reset-contract,
worktree claim-exports-labels. Esta entrega es el contrato previo a consumidores;
no habilita rutas, no cambia el reinicio actual ni ejecuta operaciones reales.

## Alcance y conservacion

Reiniciar las cantidades disponibles del inventario central activo del negocio
de la sesion administrativa, incluyendo items normales, carpetas y No venta.
Central significa owner_user_id IS NULL. No tocar stock propio de otros
usuarios, otros negocios ni filas inactivas.
Conservar IDs, fichas, identidad, imagenes manuales, precios y su historial,
contenido de carpetas, ventas, pagos, lineas/precios acordados, reservas, ordenes,
claims y recibos Mault. No borrar productos ni hacer cascadas. Las cartas de las
ordenes ya estan separadas fisicamente en paquetes: no volver a escanearlas.

Por item, reconciliar quantity_reserved con compromisos vivos: reservas activas,
sus ventas pendientes/empaquetadas y lineas, sin contar dos veces la misma
reserva. Las ordenes pagadas no vuelven a reservarse. Compromisos sin respaldo,
reservas huerfanas, cantidades invalidas o inconsistencias bloquean TODO el lote.
No corregirlos por inferencia ni tomar el contador roto como unica verdad.
Con contadores conciliados: on_hand_despues = reserved_antes;
unidades_a_retirar = on_hand_antes - reserved_antes. Reserved permanece intacto.
El helper de dominio comprueba solo esta aritmetica; no acredita conciliacion.

Bloqueos globales: claim activo/en cierre/recuperacion, importacion automatica
Mault habilitada o ingreso Mault en curso, y asignaciones pendientes de
revendedores sobre el alcance. La vista previa explica cada bloqueo; no cambia
configuraciones para desbloquearse. No cron, workers ni lecturas que expiren
ordenes. No truncar el alcance a la pagina visible.

## API propuesta (a implementar despues de integrar el contrato)

Todas las rutas requieren admin real y businessId de sesion; no aceptar businessId
ni propietario del body. No disponibles para observador, stock_owner, revendedor,
tienda anonima ni cuentas de torneos. Respuestas privadas Cache-Control: no-store.

1. POST /inventory/available-reset/preview sin body: lectura consistente sin
   expirar ordenes; devuelve AvailableStockResetPreview completo, totales antes y
   despues y bloqueos. Snapshot con hash SHA-256 canonico de TODO el alcance y
   dependencias: inventario/cantidades/versiones, compromisos, claims, precios e
   identidad relevantes, ownership y estado/configuracion/lease de Mault.
   Preview ligado al actor y negocio, con vencimiento de 15 minutos.
2. POST /inventory/available-reset/backup con {previewId,snapshotHash}: revalidar
   snapshot, devolver descarga JSON AvailableStockResetBackup y recibo opaco
   firmado, ligado a actor, negocio, hash y preview. No registrar la descarga
   como stock modificado ni incluir compradores, tokens o credenciales.
3. POST /inventory/available-reset/apply con AvailableStockResetApplyInput:
   requiere respaldo descargado, confirmacion exacta y requestId UUID. El cliente
   habilita confirmar solo despues de descarga exitosa del archivo, no despues
   de preparar el JSON. El recibo prueba que se emitio el respaldo, no que el
   usuario lo conservo. El servidor valida firma, vencimiento, actor y negocio.
   Respuesta AvailableStockResetReceipt; sin rutas o fallbacks al reset legacy.

Cambios entre preview, descarga y confirmacion -> 409, sin efectos; generar
otra vista previa y otro respaldo. No aceptar filas, cantidades o totales del
cliente como fuente de verdad. Body invalido 400, permisos 403, no sesion 401.
Solicitud repetida con el mismo requestId/payload devuelve el recibo original,
incluso vencida la vista previa; otro payload con el mismo ID -> 409.

## Transaccion e implementacion pendiente

El cambio de on_hand, movimientos negativos por unidades retiradas, auditoria
con antes/despues y recibo idempotente son atomicos. Revalidar bajo bloqueo de
inventario y dependencias en orden estable, coordinado con escrituras de
reservas/claims/Mault para impedir phantoms o cambios de configuracion durante
el reset. Un lease solo del reset no protege de escritores normales: demostrar
serializacion real antes de implementar apply. No escribir quantity_reserved.
Invalidar snapshots/caches existentes dentro y despues del commit como las
otras escrituras de inventario. Sin segunda DB/cache ni credenciales nuevas.

Reemplazar el acceso UI al reset destructivo actual; rechazar el POST legacy
antes de liberar esta funcionalidad. No dejar otro camino que borre reservas.
UI: Preparar reinicio -> cantidades conservadas/retiradas y bloqueos -> Descargar
respaldo -> confirmacion escrita -> Reiniciar disponible. Mostrar que precios
y ordenes se conservan, que los paquetes no se escanean y autoImport sigue
apagado. Si falla descargar, cambia el snapshot o vence, no habilitar aplicar.

El JSON es un respaldo del cambio de cantidades, no una copia completa de DB.
Contiene todas las filas necesarias, incluso las que no cambian. Recuperacion
operativa posterior requiere plan y autorizacion independientes: verificar
negocio/IDs, recibo/auditoria del reset y ausencia de movimientos posteriores;
nunca sobrescribir un inventario que ya recibio nuevas ventas o escaneos.

## Criterios de aceptacion y pruebas dependientes

- PGlite nuevo: reservas y ordenes intactas, pago de paquete tras nueva carga
  no consume disponibles nuevos; cancelacion libera solo el paquete.
- Conservacion exacta de precios/currency/timestamps e imagenes, ventas pagadas,
  carpetas y No venta; scope negativo otros negocios y propietarios.
- Conflictos reservas/claims/asignaciones/Mault bloquean atomicamente, sin
  cambios parciales ni reparaciones implicitas.
- Respaldo completo; hash obsoleto, expiracion, firma falsa, recibo de otro actor,
  negocio o preview, sin respaldo, retries y concurrencia real de escritores.
- Legacy deshabilitado; pruebas HTTP auth/validacion y cache freshness.
- Browser 320/390/768/1440/1788, teclado/foco, loading/empty/error y descarga.
- Gate check:new y revision cruzada. Esta etapa solo prueba tipos y aritmetica;
  no afirma esas garantias de integracion ni produce un respaldo real.

Sin borrado real ni despliegue en esta etapa. Integracion humana del contrato
antes de implementar consumidores, conforme AGENTS.md.

## Implementacion dependiente (rama codex/available-stock-reset)

Contrato #58 integrado con autorizacion humana en 9d7971d; public-status confirmo
ese SHA. Implementacion para revision, sin ejecutar el reset real ni desplegar
estos consumidores. El endpoint y helper legacy rechazan con 410.

Preview y respaldo solo guardan preparaciones en idempotency_keys existente;
no llaman listSales, expireStoreOrders ni sincronizaciones. Snapshot completo,
lecturas con orden estable y hash SHA-256; reservas comparadas por item y orden,
incluyendo FREE con item. FREE sin item es un regalo valido, no un compromiso
de inventario. Otras lineas pendientes sin ficha requieren revision.

Precision del recibo: implementado como comprobante opaco aleatorio de 256 bits,
autenticado por el servidor contra su hash persistido y el contexto actor/negocio/
preview/snapshot. No se usa una firma autocontenida ni se crean secretos de
configuracion nuevos; el token original nunca se persiste ni se incluye en el
archivo descargado, auditoria o logs. Este mecanismo conserva el vinculo y
rechazo de falsificaciones previstos por el contrato. Solo el archivo JSON de
cantidades se descarga; no compradores ni credenciales.

Se usa ACCESS EXCLUSIVE sobre tablas de inventario/dependencias durante cada
transaccion. Bloquea tambien SELECT: las altas existentes calculan cantidades
absolutas leyendo stock. EXCLUSIVE no bastaria. Estos locks son de tabla,
afectan brevemente lecturas/escrituras de otros negocios aunque sus datos no
se modifican. lock_timeout 1.5s devuelve conflicto sin cambios si no puede
adquirirlos. El trabajo dentro del lock no hace HTTP; movimientos y update son
SQL por lote. Previews/respaldos tambien necesitan esa ventana consistente.

Apply registra movimientos negativos, auditoria antes/despues y recibo en una
transaccion. Actualiza solo on_hand del stock central activo; nunca reserved,
ordenes o precios. Invalida snapshot persistido y cache API. Idempotencia ligada
a actor y payload exacto, comprobada antes de vencimiento y frescura para que
una respuesta perdida pueda recuperarse incluso despues de una nueva carga.

UI en Administracion, reemplazando el reset anterior. File System Access guarda
el archivo antes de habilitar confirmar; en navegadores sin esa API la descarga
tradicional exige ademas confirmar explicitamente que se guardo el archivo.
Cancelacion/fallo de guardado no habilita aplicar. Reintento tras respuesta
perdida conserva ID y payload, incluso vencida la vista previa.

QA: fixtures PGlite nuevos para preservacion de paquetes/precios/imagenes,
cancelacion/pago tras carga nueva, scopes, FREE, conflictos, expiracion,
idempotencia y rollback forzado. HTTP con admin real, negativos, legacy410 y
no-store. Chrome con datos sinteticos en 320/390/768/1440/1788, teclado,
movimiento reducido, bloqueos, expiracion, descarga fallida y respuesta perdida.
Job reset-postgres de CI usa PostgreSQL17 descartable en localhost, sin secretos
ni URL operativa: dos conexiones y pg_locks verifican lectores previos/durante
el reset, conflicto de snapshot y rollback por lock_timeout. Su resultado debe
ser verde antes de integrar o autorizar operacion real.
