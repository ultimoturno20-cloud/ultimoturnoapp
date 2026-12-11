# Ingreso Mault con precio calculado por UltimoTurno

Issue #43. Codex, base main/produccion 54c470d, contrato primero en
codex/mault-ut-pricing-contract. Cambio solicitado el 11/12/2026:
Mault aporta identidad/cantidad; UT establece el precio al ingresar con sus
herramientas vigentes. Reemplaza la exigencia de conservar precio o tener una
ficha previa en el nuevo flujo del PR #70. No modifica otros flujos legacy.

## Contrato propuesto

- POST /integrations/mault/priced/preview: MaultPricedIntakePreviewInput.
  Uno a tres IDs distintos de copias nuevas aprobadas. Admin y negocio de sesion,
  lectura completa, condicion registrada aceptada y autoImport apagado.
  Reconsulta cada copia; solo escribe metadata de revision/preview, no stock,
  productos, variantes ni current_prices. Permite una ficha central nueva.
- POST /integrations/mault/priced/apply: MaultPricedIntakeApplyInput.
  El servidor recupera el lote y su cotizacion ligados a actor/negocio, vencimiento
  y hash. No acepta precios, IDs de inventario ni identidad enviados por cliente.
  Revalida fuente, identidad, imagen, referencias, cambio, estado de precio y coincidencia de ficha
  y cotizacion antes de confirmar; si cambiaron, rechaza sin mutaciones parciales.
- MaultPricedIntakeReceipt registra cantidades y precio por item distinto.
  Repetir requestId devuelve el recibo original; otra solicitud para una copia
  ya ingresada no vuelve a sumar ni a cambiar su precio. Conflictos de payload
  o identidad fallan. Stock, precio, recibo y auditoria son atomicos.
  pricedItems solo incluye items con cantidad nueva agregada: una solicitud nueva
  con solo repeticiones devuelve []; reintentar el mismo requestId devuelve su
  recibo original, incluidos los precios de ese ingreso, sin recalcularlos.

## Reglas que debe reutilizar la implementacion

Usar los helpers del reparador general de UT: CoolStuff para etiquetas jugables,
TCGplayer para coleccion y PriceCharting cuando corresponde su respaldo.
Respetar la identidad exacta de expansion, numero, idioma, condicion, acabado
y estampa; los vinculos manuales de referencia siguen siendo autoritativos.
Usar el tipo de cambio vigente de la plataforma y su minimo/redondeo vigente;
no reutilizar el cambio ni el redondeo particular de claims anteriores.
No escribir un precio Mault, un importe fijo de configuracion ni un precio
existente como respaldo de una cotizacion faltante. Sin referencia acreditada,
el lote queda pendiente y no se suman unidades ni se escriben precios.

El nuevo flujo calcula tambien el precio de la ficha existente afectada por
esas copias: no congela su precio anterior. Solo afecta items del lote, nunca
lanza una reparacion global. Conserva importes/snapshots ya acordados en ordenes,
reservas, ventas y claims anteriores. Conserva stock de otros propietarios y
negocios, imagenes manuales y recibos previos; no activa autoImport o workers.
Varias copias del mismo item acumulan cantidad y comparten una sola cotizacion,
calculada con las etiquetas finales del lote, independientemente de su orden.

## Secuencia y validacion

Contrato integrado con autorizacion humana en PR #71, main/produccion cc8de32.
PR #70 implementa ahora los endpoints/helpers y el boton sin repetir seleccion
ni confirmacion de Mault; pendiente de integracion y publicacion funcional.
Preview y recibos usan idempotency_keys existente, ligados a actor/negocio.
La cotizacion resuelve catalogos sin crear productos y reutiliza prioridad y
redondeo del reparador de UT. Una transaccion corta revalida la revision bajo
locks de inventario/referencias antes de guardar; no incluye llamadas de red.
Los locks tambien cubren lectores legacy que luego escriben cantidades absolutas.
Los precios anteriores acordados en ordenes no se tocan; no hay migraciones,
configuracion automatica, reparacion global ni workers nuevos.
La implementacion requiere QA sintetico: nueva ficha sin precio, existente con
precio desactualizado, referencias exactas/ambiguas/faltantes, dinero/redondeo,
ordenes previas intactas, scopes negativos, rollback, cambios concurrentes e
idempotencia. Pruebas/CI y revision cruzada se registran en cada PR.
