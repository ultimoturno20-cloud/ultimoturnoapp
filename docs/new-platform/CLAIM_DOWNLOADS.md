# Descargas de claims cerrados

Al cerrar un claim se conservan las ordenes y aparece un panel en Ordenes con
Descargar sobrantes y Etiquetas PDF. Las mismas acciones permanecen en el
Historial de claims, visible aun sin claim activo y despues de recargar.

## Sobrantes

PNG 5x6, hasta 30 entradas por archivo. Solo cartas no ignoradas con unidades
sin comprador al momento del cierre. Reutiliza allocateClaimBuyerUnits: un
nombre sin comas asigna todas las copias; casilleros vacios dejan unidades libres.
Incluye imagen o marcador de falta de imagen, nombre, edicion/numero, precio
unitario exacto ARS/USD y cantidad restante. No convierte monedas ni redondea
precios al entero. No representa disponibilidad actual despues de otras ventas.

## Etiquetas

PDF A4 con etiquetas de 60 mm de ancho y alto variable, margenes de 10 mm,
hasta tres columnas y separacion para recortar. Imprimir al 100% / tamano real.
Cada etiqueta contiene solamente comprador, nombres de cartas y total de ese
comprador en el claim. Sin precios por carta, subtotales, cantidades, marca ni
encabezado del claim. Incluye nombres de frees y destinatarios que solo reciben
frees; total sin cargo cuando corresponde. Pedidos largos continuan en otra
etiqueta con el comprador y numero de continuacion. Se conserva ARS y USD por
separado. Texto rasterizado a 300 dpi para conservar Unicode con las fuentes
del navegador. pdf-lib se carga dinamicamente solo al descargar etiquetas.

## Contrato y aislamiento

GET /claims/:claimId/exports requiere administrador y negocio propio. Valida
UUID, claim cerrado y snapshot existente. Respuesta privada no-store. Lee la
copia de workspace de audit_log.before_data de claim.close, ya guardada por el
cierre existente; buildClaimOrderPlan conserva asignaciones, frees y precios.
Editar despues cartas u ordenes no reescribe los datos historicos descargados.
Solo las imagenes faltantes pueden recuperarse desde la referencia actual.
Si un claim antiguo no conserva snapshot se informa el error; no se reconstruye
silenciosamente desde datos que pudieron editarse.

No hay migraciones ni cambios en closeActiveClaim, reservas, ventas o stock.
La consulta nueva no expira ordenes ni sincroniza inventario. Una descarga
fallida puede reintentarse sin reenviar el cierre. Estados vacios, carga y error
se muestran en la interfaz; se bloquea doble descarga durante cada generacion.

## Validacion

Base: origin/main y produccion f0c3d1e al iniciar. Rama codex/claim-exports-labels.
Regresiones DB: cantidades parciales, total ARS/USD, frees, solo frees, snapshot
faltante, roles/negocio/UUID, edicion posterior, reintentos y sucesor activo
intacto. PDF: nombres largos/Unicode, continuaciones sin omitir filas, ancho de
60 mm, margenes A4 y formato compacto exacto.
Chrome con API/PGlite nuevos y ficticios: 320/390/768/1440/1788 px sin overflow,
PNG multiples, PDF, recarga de historial, 400/401/403/404, no-store, errores y
reintentos, stock y claim activo iguales antes/despues y cero escrituras de las
descargas. Recorrido de cierre en UI verificado con respuesta interceptada,
sin enviar POST al servidor. Foco de teclado y movimiento reducido comprobados.
PDF final renderizado con Poppler y revisado visualmente, incluyendo caracteres
japoneses. Revision cruzada sin hallazgos bloqueantes tras corregir snapshots y
conservar resumen del historial. No se uso produccion para QA ni se cerro el
claim real. Publicacion se verifica por SHA en public-status tras CI/merge.
