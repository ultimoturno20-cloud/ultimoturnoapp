# Imagenes de Mault por identidad — 09/12/2026

Issue #43, sin OP. Base main/produccion 286f35c. Responsable Codex, rama
codex/mault-image-identity en worktree claim-exports-labels. Contrato primero;
implementacion dependiente en PR posterior.

Problema: preparar imagenes depende hoy de confirmar la condicion de una carga;
la lectura inicial no vincula imagenes. El usuario solicita conectar nombre,
numero y expansion para disponer de las imagenes sin cargar stock ni precios.

POST /integrations/mault/images/resolve, body {copyId:string}, respuesta
MaultImageResult. Una copia por request, admin/negocio de sesion/clave vinculada,
coleccion autorizada y lease existente. Reconsulta la fuente, conserva checkpoints
de lectura y valida nombre, numero completo, expansion/codigo e idioma. Un ID
externo insuficiente puede resolverse por los campos de identidad, siempre con
detalle de catalogo unico y validacion del recurso de imagen. Los denominadores
informados no se ignoran. Idioma distinto, estampa, japones o ambiguedad requieren
revision; no se usa una imagen de otra impresion como respaldo.

Solo se actualiza resolved de la copia de Mault, con comparacion del payload y
fingerprint bajo lease para no guardar imagenes obsoletas. No cambian estado,
razones de elegibilidad, updated_at/orden, recibos, stock, precios, productos ni
imagenes manuales del inventario. Una imagen manual de Mault no se reemplaza por
otra automatica. Copias ya ingresadas no se reprocesan. Fallos de proveedor se
informan en imageError sin destruir una imagen manual ni aprobar una carga.

El cliente resuelve las imagenes faltantes de las copias visibles secuencialmente,
sin afirmar que una pagina equivale al catalogo completo. Cancela las siguientes
solicitudes al cambiar pagina, salir o iniciar una accion; espera el request en
curso antes de una escritura que use el mismo lease. No reintenta fallos en bucle
por polling. Actualizar estado permite reintentar de forma explicita.

maultResolvedImageMatches acredita tambien nombre y expansion, ademas del
fingerprint existente (que no contiene esos dos textos). Evita mostrar/reutilizar
una imagen obsoleta si cambian; no altera fingerprints ni recibos anteriores.

Sin nueva migracion/cache/base de datos. No activa autoImport/worker ni modifica
precios o cantidades. QA con proveedores sinteticos, regresiones negativas y
PGlite nuevo; muestra fuente real solo en lectura, sin exportar claves o compradores.
Gate y revision cruzada antes de publicar. Produccion se confirma por SHA.
