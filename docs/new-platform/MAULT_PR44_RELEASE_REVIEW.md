# PR #44 — revision para release, 27/11/2026

## Actualizacion de integracion — 05/12/2026

El usuario autoriza actualizar PR #44 y publicar con importacion desactivada,
sin modificar stock ni precios actuales. Integracion en worktree propio,
rama codex/mault-release-update, mediante merge de origin/main 3e1f489 sobre
el head previo e23356f, sin reescribir historia ni editar el worktree anterior.
El merge conserva las descargas de sobrantes, historial compacto y etiquetas.

Se agrega una regresion con credencial sintetica presente: status y preview
mantienen enabled=false, autoImport=false, colecciones vacias y baseline pendiente;
run es rechazado sin consultar al proveedor, sin copias ni cambios en las filas
de inventory_items/current_prices (incluidos cantidades y centavos).
Chrome local con respuestas sinteticas: 320/390/768/1440/1788, formulario,
controles desactivados, sin desbordes, vacio/error/reintento, teclado y movimiento
reducido; ninguna escritura. La cobertura previa de imagenes sigue documentada
abajo; esta verificacion nueva corresponde al estado de release desactivado.

La evidencia operativa del PR/issue del 01/12 reemplaza el bloqueo Vercel de
noviembre: aislamiento y retiro de previews completados con autorizacion.
La consulta local de control del 05/12 vuelve a dar HTTP403; no se alteran
variables ni despliegues manualmente. El release usa GitHub/main y comprueba
el SHA publicado por public-status, estaticos y rechazo privado sin autenticar.
No se inicia worker, lectura/baseline, importacion historica, reset ni reparador
de precios. Las migraciones 0064/0065 solo agregan estructuras de Mault.
CI, revision final y SHA efectivamente desplegado se registran en el PR.
Las secciones de noviembre inferiores son evidencia historica.

Base de la revision independiente: `7cbeb98`, contra main `f0c3d1e`.
Issue #43; sin OP. El usuario solicita revisar y desplegar conservando todo el
inventario. La integracion y la carga automatica son pasos distintos.

La revision cruzada fue realizada por otro agente Codex en modo solo lectura,
con reproducciones sinteticas en PGlite nuevo. No es una aprobacion humana ni
autoriza un merge del autor. Las correcciones se publican en el mismo PR.

## Hallazgos y correcciones

| ID | Prioridad | Problema comprobado | Correccion |
| --- | --- | --- | --- |
| R44-1 | P1 | Sumar una copia redondeaba ARS 1250.50 a 1300 y cambiaba manual_override | Opcion interna de alta que omite completamente escribir current_prices para items existentes de Mault; conserva ARS/USD, flag y timestamp |
| R44-2 | P2 | Un vinculo manual podia intercalarse entre lectura y asociacion automatica, incluso con producto compartido | Link manual transaccional y bloqueo compartido de card_products antes de leer/escribir referencias; Mault usa orden producto -> item |
| R44-3 | P2 | Holofoil generico USD99 ganaba el LIMIT frente al Poke Ball correcto USD5 y luego se ocultaba | Filtrar subtipos acreditados antes de ORDER BY/LIMIT en ambas lecturas de stock; legacy y overrides humanos conservan comportamiento |
| R44-4 | P2 | reverse holo/reverse, poke ball/pokeball, master ball/masterball y JP/JA creaban otro SKU | Aliases seguros, nombres base quitando solo acabados conocidos entre corchetes y prefijos cerrados de expansion; conserva valores almacenados, estampa, idioma y diferencias de impresion |
| R44-5 | P1 de release | Worker remoto no usaba dispatch y faltaba rewrite de integraciones | Dispatch remoto, ruta directa local y rewrite explicito /api/integrations/mault/:path* |

Los numeros de stock legado pueden omitir denominador; se reutilizan solo con
nombre/edicion/idioma/acabado/ubicacion compatibles y coincidencia unica. Dos
denominadores informados contradictorios nunca se fusionan. El contrato puro
de vinculacion de catalogo conserva su validacion estricta.

Regresiones nuevas: precio fraccional y fila de precio intacta al sumar stock,
reserva e imagen manual preservadas; referencias humanas sobre producto
compartido y rollback de link; Poke/Master/Dusk con Holofoil mas caro competidor;
aliases de acabado/idioma y denominador opcional; URL remota/local del worker
sin red real ni salida de credenciales y rewrite Vercel.

El gate completo y el CI deben corresponder al ultimo HEAD, no al 7cbeb98
revisado inicialmente. Ver evidencia final en el PR y la issue.

El revisor independiente releyo el diff final y dio por cerrados R44-1 a R44-4
por codigo, sin hallazgos adicionales en esas correcciones. Se confirmaron las
regresiones focalizadas, incluida la variante con nombre anotado y expansion
ME:. No se probo concurrencia real en PostgreSQL; el mecanismo usa transacciones
y locks de producto compartidos, con orden coherente respecto a los items.
El ingreso vuelve a leer y validar la ficha bajo esos locks antes de escribir,
para no usar metadata vieja ni perder etiquetas editadas mientras esperaba.

Gate local: 344 pruebas aprobadas, lint, tipos, DB temporal y build. Los focos
finales comprueban tambien el nombre anotado y el prefijo de expansion legacy.
La publicacion debe esperar el CI del commit final, registrado en el PR.

## Comprobaciones operativas

- Main y produccion observados en f0c3d1e antes de esta entrega; el PR seguia
  abierto, mergeable y con check anterior aprobado. Se requiere CI del nuevo head.
- Las migraciones 0064/0065 son aditivas: tablas/columna/indices de Mault. No
  cambian cantidades, reservas ni precios existentes.
- Vercel incluye packages/db/{migrations,seeds}/** en la funcion, maxDuration
  300 segundos. La UI usa dispatch para remoto; el worker ahora tambien.
- Configuracion inicial disabled/autoImport=false, sin colecciones autorizadas.
  No se inicia worker, importacion historica ni reset durante este release.
- No se abrieron previews ni se modificaron variables remotas. La sesion local
  de Vercel responde HTTP403 incluso en la consulta de cuenta; no permite
  acreditar el alcance de entornos ni el retiro de previews antiguos.

## Secuencia pendiente del release

1. Cerrar revision de correcciones y CI del head final.
2. Renovar acceso Vercel o confirmar evidencia del aislamiento exigido por
   AGENTS.md: credenciales operativas solo en Production, sin overrides de rama
   ni previews antiguos con acceso a la base real. Nunca publicar valores.
3. Merge humano en GitHub, sin bypass. AGENTS.md reserva esa ejecucion al humano.
4. Observar el despliegue automatico de main y comparar el SHA resultante
   (puede ser squash) con /api/public-status. Hasta entonces no afirmar online.
5. Verificar estaticos y rechazo privado sin autenticar, sin QA de stock/pedidos.
   Configurar Mault solo en Production y mantener importacion desactivada hasta
   el siguiente paso operativo autorizado.

No se borra inventario. Carga historica, precio inicial de nuevas cartas y
eventual reinicio requieren su alcance operativo, respaldo recuperable y
confirmacion especifica. Para rollback de codigo, preparar revert revisado;
conservar tablas y recibos de Mault. No ejecutar DROP, reset ni rollback de datos.
