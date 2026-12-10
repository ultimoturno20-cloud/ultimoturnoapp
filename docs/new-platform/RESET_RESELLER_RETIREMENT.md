# Baja de asignaciones de revendedores al reiniciar

Pedido humano posterior al PR59: dar de baja las asignaciones a TODOS los
revendedores para poder reiniciar el stock. No borrar ni desactivar cuentas.
Responsable Codex, issue57, sin OP; base main/produccion90035cc. Contrato previo
a consumidores conforme AGENTS. No se ejecutan operaciones reales en este PR.

POST /inventory/available-reset/preview acepta body vacio (comportamiento previo)
o {retireResellerAssignments:true}. Solo admin real del negocio de sesion.
La opcion queda en la preview persistida y en el hash, no se acepta desde apply.
Preview informa cantidad de asignaciones, revendedores y unidades a retirar.
Scope: todos los revendedores con asignaciones sobre el inventario central
activo de ese negocio. No otro negocio, propietarios privados o filas inactivas.

Con opcion false/ausente, las asignaciones siguen bloqueando como antes.
Con true, asignaciones disponibles se devuelven en la MISMA transaccion que
retira el disponible: incrementar quantity_returned por el saldo restante
(assigned-sold-returned), evento return y auditoria especifica. No borrar filas,
cuentas, historial de ventas, liquidaciones ni solicitudes. No afectar precios.

Orden central pending/packed asignada a revendedor con lineas en el scope o
pedido reseller_orders pending con items en el scope BLOQUEAN el lote entero.
No cancelar, desasignar ni modificar esos pedidos para sortear el bloqueo: sus
callbacks de cobro/cancelacion consumen el saldo asignado. Error visible como
reseller_pending_order. Una reserva central NO asignada a revendedor se conserva
normalmente. Las lineas FREE sin item siguen intactas.

Respaldo incluye todos los contadores/IDs/versiones de las asignaciones antes
de retirarlas. Cualquier cambio incluso con igual saldo agregado invalida el
hash. Firmas/bindings, vencimiento, retries, no-store, scope y permisos iguales
al contrato de reinicio. Eventos, devoluciones, stock y recibo son atomicos;
sin doble devolucion en retry ni aplicacion parcial si falla un paso.
Receipt informa asignaciones y unidades retiradas. Sin flag en preview previa,
apply nunca devuelve asignaciones silenciosamente.

ACCESS EXCLUSIVE y snapshot incorporan reseller_orders, reseller_order_items y
reseller_stock_events para impedir alta concurrente de pedido/evento. La UI
ofrece un checkbox claro para retirar asignaciones de todos los revendedores;
cambiarlo descarta preview/respaldo/confirmacion y exige nueva descarga. Muestra
conteos y bloqueos antes de aplicar. No habilitar el boton solo quitando bloqueos.

Aceptacion dependiente: cuentas/pagos/precios/reservas inalterados; baja de varios
revendedores, aislamiento por negocio/propietario, respaldo completo, identidad
de asignaciones con saldo igual, bloqueos por ambas clases de pedidos pendientes,
rollback forzado/retry, HTTP auth/body y QA UI cinco anchos. Extender regresion
PostgreSQL efimera de CI para alta concurrente de pedidos. Gate y revision
cruzada antes de integrar consumidores; no usar produccion como QA.

## Implementacion

Contrato60 integrado en7385763 antes de consumidores. Rama de implementacion
codex/reset-reseller-retirement. Snapshot incorpora filas completas de
asignaciones, pedidos del portal y eventos; locks cubren las tres tablas.
Devoluciones por lote y eventos return con referencia available_reset se
registran junto con stock, auditoria antes/despues y recibo idempotente.
No doble conteo: unidades devueltas de consignacion no se suman al stock fisico.

Un pedido pendiente del portal bloquea tambien el modo sin baja: no se permite
sortear esa proteccion quitando el checkbox si un saldo fue devuelto antes por
una operacion antigua. Las reservas centrales no asignadas siguen conservadas.

Pruebas aisladas: varios revendedores, preservacion exacta de cuentas, pagos,
precios y reservas; propietario fuera del alcance; cambio de identidad con
igual saldo; respaldo y retry; ambas clases de pedidos y rollback forzado.
HTTP verifica flagbooleano y rechaza inyectarlo en apply. Chrome prueba opcion
activada/desactivada en cinco anchos y descarte de backup/confirmacion al cambiar.
Regresion PG efimera extiende el caso de reset retenido: pedido concurrente espera
el lock y luego se rechaza al no quedar asignacion; no crea un pedido huerfano.
Resultados completos se registran en el PR. Ninguna operacion real forma parte
de QA; la baja real sucede solo al confirmar la nueva preview con su respaldo.
