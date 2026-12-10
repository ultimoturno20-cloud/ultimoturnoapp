# Retiro temporal del sector de Revendedores

Pedido humano: eliminar el sector hasta tener un sistema mas pulcro. Responsable
Codex; issue63, sin OP, base ef6a157, worktree claim-exports-labels. Primera entrega solo
contrato/politica compartida; no consumidores ni cambios de datos.

resellerSectorEnabled=false es fijo en el codigo compartido. No crear switch
de configuracion ni credenciales. Reactivar requiere una entrega revisada.
isResellerSectorApiPath delimita /reseller, /resellers y sus descendientes, mas
/sales/:id/assign-reseller. Consumidores responden 410 con aviso claro antes de
autenticacion/lecturas operativas; el retiro no transmite datos privados.

Quitar entradas Admin Revendedores y Asignar a revendedores de stock_owner.
El acceso directo /admin/revendedores vuelve a Inicio (stock_owner a Cargar stock);
el portal /portal-revendedor y sus subrutas muestran aviso de retiro, sin montar
login o portal ni consultar endpoints. No alterar autenticacion general, tienda,
torneos o permisos/credenciales persistidos.

Ordenes/Caja/Inventario dejan de solicitar /resellers. Inventario paginado conserva
su DTO pero devuelve resellers=[]; no ofrece nuevas asignaciones. Ocultar botones,
selectores y cuentas de revendedores de las vistas comunes. Mantener solo los
identificadores historicos necesarios para entender ordenes anteriores.

No borrar tablas, cuentas, ventas, pagos, asignaciones o pedidos como parte del
retiro. No sumar/restar cantidades ni cambiar precios. Los callbacks internos
de ordenes siguen disponibles para cobro/cancelacion de operaciones anteriores.
El mantenimiento previamente autorizado (eliminar pendientes de revendedores
en Ordenes y reiniciar disponibles con respaldo/baja de asignaciones) permanece
fuera del sector retirado; no habilita nuevas ventas/asignaciones del portal.
No saltar los bloqueos por pedidos pendientes o reservas inconsistentes.

Consumidores en PR posterior al merge de este contrato. Pruebas HTTP 410 en todas
las familias/roles sin efectos DB; /sales/:id/cancel y reset conservados. Probar
Ordenes/Caja/Inventario sin llamadas al sector y portal/direct links retirados,
admin/stock_owner y cinco anchos con teclado, estados vacio/error/carga e imagenes.
Gate check:new, CI y revision cruzada antes del despliegue autorizado. QA aislada,
sin operar sobre datos reales ni abrir previews con credenciales de produccion.

## Implementacion

Contrato64 integrado en6fa920a antes de consumidores; rama codex/retire-resellers.
Gate despues de normalizar dispatch y antes de auth/lecturas: todos los roles
reciben410 en las rutas retiradas. Inventario conserva resellers=[] sin consultar
perfiles. No se modifican helpers DB ni contratos monetarios; mantenimiento de
ordenes y reset conserva su comportamiento anterior y sus bloqueos.

UI quita navegacion, montaje del sector/portal y controles de asignacion. Root
monta solo un aviso en el portal retirado, sin API ni credenciales. Marcadores
admin anteriores vuelven a Inicio; stock_owner termina en Cargar stock. En
Configuracion se ocultan solo las cuentas exclusivamente reseller; las de roles
mixtos siguen visibles y no se modifica ningun rol o cuenta persistida.

QA aislada HTTP: familias/rutas/metodos y cuatro contextos (sin sesion, admin,
stock_owner y reseller); stock, usuarios y ordenes identicos tras rechazos.
Cancelacion de orden anterior y preview de reset siguen disponibles y conservan
la reserva del comprador directo. Actualizadas regresiones de inventario e
islamiento para el retiro intencional de resellers. Tipos y12 checks enfocados OK.

Chrome con API/PGlite nuevos, no mocks operativos: admin/stock_owner y marcadores,
Ordenes/Inventario/Caja sin llamadas al sector, mantenimiento de cancelacion y
reset funcionando. Portal en320/390/768/1440/1788 sin login/API, sin desborde y
teclado/reduced motion. Configuracion verifica cuenta pura oculta y cuenta mixta
visible (overlay sintetico de lectura, sin cambiar roles). Resultados completos
del gate/CI y revision final se registran en PR antes del despliegue autorizado.
