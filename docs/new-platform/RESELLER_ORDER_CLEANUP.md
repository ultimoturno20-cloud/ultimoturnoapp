# Eliminacion conjunta de ordenes pendientes de revendedores

Pedido humano dentro del reinicio de stock: eliminar todo pedido de revendedor
que este en Ordenes. Responsable Codex, issue57, sin OP; base f5e71f8, rama
codex/cancel-reseller-orders. Un editor en main.tsx (integracion pequena); resto
de logica/estilos en modulos independientes. No cambia esquemas, DTO, contratos
compartidos, DB helpers ni endpoints. No requiere un contrato API nuevo.

Se reutiliza POST /sales/:id/cancel, el mismo de Eliminar orden. Soft cancel
auditado: libera reservas y asignacion de esa orden mediante el helper existente,
queda en historial y sale del tablero activo. No borra ventas, pagos o cuentas.
Solo reservation pending/packed con assignedResellerUserId explicito. Nunca
inferir revendedor por nombre del comprador; excluye compradores directos,
ventas paid/delivered y canceladas. Pedidos propios del portal de Revendedores
no son ordenes centrales de esta pantalla y no se incluyen silenciosamente.

La herramienta vive en Ordenes, solo admin. Usa el conjunto completo de sales
que ya recibe la vista, no la columna, tablero, filtro o seleccion visibles.
Muestra candidatos y cantidad antes de confirmar. Captura IDs, elimina duplicados
y envia cancelaciones secuenciales. Cada endpoint revalida estado en transaccion;
un cobro simultaneo impide cancelar esa orden. La asignacion a revendedor no
puede quitarse por las rutas existentes, por lo que no se transforma en directa
durante el lote. No aumenta privilegios: admin ya dispone de cancelacion manual.

Actualiza cada resultado local solo si el servidor responde id exacto y cancelled.
No fuerza lecturas /sales o catalogo adicionales que expiren otros pedidos.
No llama onCancel de App (absorbe errores): usa request directo para detener
el lote si falla una orden o se pierde una respuesta. No reintenta ningun POST
automaticamente; ante resultado incierto bloquea el boton hasta recargar para
volver a identificar pendientes reales. Muestra confirmadas y explica posible
resultado desconocido. Cada orden es atomica; el lote puede quedar parcial y
esa condicion se informa, no se afirma rollback global ni eliminacion total.

La liberacion de reservas autorizada afecta solo estas ordenes. El posterior
reinicio necesita otra vista previa y respaldo: no reutilizar el archivo anterior.
No se ejecutan operaciones reales como QA. Regresiones selector/scopes/250items,
sin retry tras error y conservacion de orden directa que comparte carta con
la de revendedor. Chrome cinco anchos, teclado, estados vacio/error/carga y
confirmacion cancelada. Gate, revision cruzada y CI antes de release autorizado.

Si una pendiente tiene pagos parciales, la lista y la confirmacion lo indican.
Se conserva el registro del pago; no se emiten devoluciones automaticas.
Al salir de la pantalla se detienen los siguientes POST del lote; la peticion
que ya estaba en curso puede completar su cancelacion y debe verificarse.
