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
Cada etiqueta contiene comprador, nombre/expansion/numero de cada carta y total
de ese comprador en el claim. Sin precios por carta, subtotales, cantidades, marca ni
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

## Vista previa antes del cierre

El claim activo agrega Vista previa de etiquetas junto a Exportar ordenes.
Reutiliza GET /claims/orders/preview y el mismo generador PDF A4 de 60 mm.
Requiere compradores y precios completos; incluye destinatarios de solo frees.
El nombre del archivo contiene PREVIA y el aviso aclara que las asignaciones
pueden cambiar hasta cerrar. El contenido sigue siendo solo comprador, cartas
y total. No crea ordenes, reservas ni modifica stock/claim.

Se valida el ID contra el claim elegido antes de generar; si otro operador
cambio el claim, se informa que hay que actualizar. Un lock evita doble clic
y bloquea el cierre local mientras genera. Fallos liberan el lock para reintentar.
No hay cambios de backend ni endpoints nuevos. Revision cruzada sin bloqueantes.
Chrome local con respuestas sinteticas: cinco anchos sin overflow, PDF renderizado,
foco/movimiento reducido, estado sin compradores, carga, doble clic, error/reintento,
claim cambiado, cero escrituras y stock/claim local intactos despues de descargar.

## Historial compacto

El historial se muestra cerrado por defecto mediante details/summary nativos,
con titulo, contador y Ver historial/Ocultar. No desplaza la mesa con todos los
claims al ingresar. Al abrir, la lista tiene scroll propio (hasta 420 px / 55vh)
y conserva todos los claims, importes, descargas y mensajes. No recorta datos.
El panel de descargas inmediatamente despues de cerrar sigue abierto; solo el
historial usa el plegado. Sin cambios de API, cierres, stock o generacion PDF.
Validacion visual con 24 claims sinteticos a 320/390/768/1440/1788 px: barra
cerrada menor a 85 px, sin overflow horizontal, lista completa y scroll interno,
Enter/Espacio, foco visible, estados vacios y ambas acciones de descarga.
Revision cruzada sin hallazgos bloqueantes. No se uso produccion para QA.

## Identificacion de cartas en etiquetas

Vista previa e historial comparten formatClaimLabelCard: nombre - expansion -
#numero. Conserva ceros, barras y numeros de promos; evita duplicar el prefijo #.
Si falta expansion o numero, omite ese dato y el separador sin inventar valores.
Los frees agregan la expansion disponible y conservan su nombre final.

El preview existente agrega cardNumber opcional a sus lineas, tomado de la
carta original; no usa precios o nombres generados para adivinar el numero.
El historial sigue tomando nombre/expansion/numero del snapshot de auditoria,
aunque las cartas actuales se editen. No hay migraciones ni cambios de cierre,
stock, cantidades, precios o importes. El PDF conserva 60 mm de ancho y ajusta
identidades largas mediante saltos de linea, sin precios individuales.

Regresiones de formato, ceros/metadata faltante, preview con identidad completa
y snapshot posterior a ediciones aprobadas. Chrome local: vista previa e
historial sinteticos, PDF generados/renderizados con Poppler y revisados, cinco
anchos sin overflow, errores/reintentos/claim cambiado/doble clic y cero escrituras.
Revision cruzada sin bloqueantes. No se uso produccion para QA.

## Etiquetas de ordenes pendientes

Ordenes ofrece Etiquetas de pendientes en tablero y lista. Genera un PDF A4
con etiquetas de 60 mm, una por comprador, para TODAS las reservas con estado
pending. No incluye packed/paid/delivered/cancelled ni ventas directas. No usa
la busqueda, el tablero, filtros, seleccion ni paginacion visibles. Las ordenes
del mismo comprador se agrupan con todas sus lineas y la suma de sus totales
(ARS/USD), no el saldo restante tras pagos parciales. Incluye frees.

GET /sales/pending-labels requiere administrador y negocio propio; respuesta
private,no-store. Una consulta SELECT toma ordenes/lineas actuales, sin LIMIT.
No invoca expiracion de pedidos web, inicializa tableros ni modifica reservas,
stock, ventas o claims. La identidad usa inventario del negocio; referencias de
claim y catalogo exactas respaldan lineas sin inventario. Datos ausentes se
omiten sin inventar expansion/numero. El PDF reutiliza createPackageLabelsPdf;
las descargas previas de claims conservan su wrapper y comportamiento.

Boton con carga, bloqueo doble clic y mensajes vacio/error/reintento; consulta
fresca cada vez. PDF ordenes-pendientes-etiquetas-A4.pdf, imprimir 100% / tamano
real. Fuente: estado actual de ordenes, a diferencia del historial de claims
que conserva su snapshot de cierre.

Validacion: 140 ordenes sinteticas, 135 elegibles sin truncar, matriz de estados,
roles/negocio, compradores repetidos, pagos parciales, ARS/USD, frees, identidad
sin inventario y snapshot operativo antes/despues identico. Chrome con API y
PGlite nuevos: ambos modos a 320/390/768/1440/1788 px, boton contenido, busqueda
sin resultados no recorta exportacion, 401/403/no-store, vacio/error/reintento,
doble clic produce un GET, PDF renderizado con Poppler y revisado, ventas/stock/
claim intactos y ningun POST desde las descargas. Se comprobo un desborde de
pagina preexistente del tablero a 768 px (igual sin boton); no se amplifica y
la accion nueva permanece dentro del viewport. Revision cruzada sin bloqueantes.
No se uso produccion para QA.

## Agrupacion por comprador

Etiquetas de pendientes agrupa por normalizeClaimBuyerKey (mayusculas y espacios),
conservando todas las lineas, expansion/numero y frees. No une nombres parecidos
ni elimina acentos. Nombres vacios no identifican al comprador: esas ordenes
permanecen separadas como Sin nombre. El encabezado conserva el primer nombre
normalizado para mostrarlo. Una lista larga conserva las continuaciones del PDF.

Cada ID de orden aporta su total una sola vez, aunque el JOIN devuelva varias
lineas. ARS y USD se acumulan en centavos y se muestran por separado. La UI
informa cantidad de compradores, en lugar de confundirla con cantidad de ordenes.
No cambia las ordenes reales, reservas, pagos, stock o claim; misma consulta de
lectura y filtro exclusivo status pending, mismo formato A4 de 60 mm.

Validacion: 135 ordenes elegibles agrupadas en 134 compradores; orden con varias
lineas sin doble total, suma exacta de centavos, mayusculas/espacios, nombres
cercanos y vacios, scopes y snapshots operativos intactos. Chrome local: tres
ordenes pendientes producen dos compradores, todas las cartas y total ARS/USD
correctos, ambos modos/cinco anchos, filtros/vacio/error/reintento/doble clic,
PDF renderizado y revisado, sin POST ni cambios de ventas/stock/claim. Revision
cruzada sin bloqueantes. La primera corrida local se interrumpio por C: casi
lleno; se repiten los temporales aislados en D: sin borrar datos operativos.

## Cartas repetidas y cantidades

En etiquetas de pendientes, cartas con la misma identidad aparecen una vez con
la cantidad sumada (x3 cuando hay tres copias). Tambien muestra xN para una sola
linea con varias unidades; omite x1. Conserva las etiquetas agrupadas por comprador
y su total previo, sin volver a sumar importes ni modificar las ordenes.

El endpoint agrega identityKey por linea y consolidateCards en el documento.
La identidad incluye nombre, expansion y numero por separado (tupla JSON), junto
con atributos de variante cuando estan completos. Expansiones, numeros, idiomas,
acabados o grados distintos no se combinan. Cuando falta metadata completa, usa
una fuente exacta de inventario/catalogo/claim; sin esa evidencia, mantiene la
linea separada. No se identifica una carta solo por su texto impreso.

La API conserva todas las lineas originales, cantidades e importes unitarios;
solo el constructor del PDF agrupa filas y suma cantidades. El flag se activa
unicamente para pendientes, de modo que preview/historial de claims conservan su
formato anterior. Cambios aditivos de contrato, sin migraciones ni escrituras.

Regresiones: 1+2 copias -> x3, expansion/numero/variante distintos separados,
fuentes desconocidas no se mezclan, una linea de tres copias, totales y arrays
originales intactos. Chrome local verifica el PDF real con x3, otra expansion y
otro numero separados; tablero/lista, cinco anchos, filtros/errores/reintentos,
doble clic, permisos y ventas/stock/claim intactos. PDF A4 de 60 mm renderizado
con Poppler y revisado visualmente. Revision cruzada sin bloqueantes. Temporales
de QA aislados en D: por el espacio limitado de C:. Sin QA sobre produccion.
