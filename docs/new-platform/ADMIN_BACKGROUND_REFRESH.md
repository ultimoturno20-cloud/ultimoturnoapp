# Refresco administrativo y egress

Issue #72, Codex, rama codex/reduce-idle-sector-refresh. Base main/produccion
fd50bef. Seguimiento OP-1.3 y medicion acotada OP-1.5; no completa OP-1.4c.2b,
OP-1.5 ni el plan de optimizacion. Implementacion pendiente de PR integrado y
publicacion autorizada; no son cambios operativos de stock, ordenes o precios.

El temporizador del panel general descargaba el sector completo cada 15 s.
Inicio pedia stock, movimientos, auditoria y ventas; Ordenes pedia ventas,
claim y stock; Claims pedia claim y stock. Mantener abierta una pantalla sin
cambios repetia esas lecturas, incluso con cantidades disponibles en cero.

## Comportamiento

- El temporizador solo actualiza /claims en Claims y Claim en vivo; nunca pide
  stock ni ventas por inactividad. Claim en vivo conserva su consulta cada 15 s.
- Navegacion, volver a la pestana, guardados y Actualizar sector conservan sus
  lecturas anteriores. Los eventos de precio entre pestanas mantienen stock
  fresco y los reintentos existentes si fallo esa actualizacion explicita.
- El encabezado dice Claim en vivo o Actualizado con hora, y explica cuando se
  recargan los datos. Las otras pantallas no prometen sondeo automatico.
- Una recarga completa reserva su ejecucion, cancela y espera la lectura de
  claim de fondo. No se superponen sondeos entre si ni con esa recarga. Al salir
  del sector se cancela el sondeo; sus respuestas tardias no aplican estado.
- Se conserva createAdminApi y sus barreras de escrituras, revision y sesion.
  No se agrega otra cache, transporte, endpoint, contrato o base de datos.

No cambia la persistencia, stock fisico/disponible/reservado, ordenes, precios,
cierre por ID, rankings, snapshots acordados, exportaciones ni autoImport Mault.
No se cierran claims ni se ejecutan operaciones reales para verificarlo.

## Medicion aislada

Chrome, misma API simulada y reloj controlado en ambas interfaces. Baseline:
bundle productivo fd50bef; despues: main.tsx modificado. Fixture con 1000 fichas,
200 ordenes de cinco lineas y claim abierto de 250 cartas. Cuatro ticks de
15 segundos, tras completar la carga inicial; sin foco, navegacion o guardados.
Los bytes son JSON UTF-8 recibido por el navegador, MB decimales:

| Sector | Requests antes / despues | MB antes / despues en 60 s |
|---|---|---|
| Inicio | 16 / 0 | 6,39 / 0 |
| Ordenes | 12 / 0 | 6,83 / 0 |
| Caja | 12 / 0 | 6,39 / 0 |
| Claims | 8 / 4 | 5,38 / 0,44 |
| Claim en vivo | 4 / 4 | 0,44 / 0,44 |

Esto demuestra solicitudes completas evitadas en el navegador. No cuantifica
GB reales de Supabase, red PostgreSQL ni ahorro global mensual: quedan otros
consumidores, workers, lecturas explicitas y contratos de paginacion pendientes.
La medicion integral sigue en OP-1.5 y el picker de Ordenes en OP-1.4c.2b.

Regresiones del coordinador: deduplicacion, cancelacion y respuesta retenida,
lectura bloqueada por recarga completa, fallo/reintento y guardado de comprador
con respuesta anterior descartada por createAdminApi. QA de UI/gate completo y
revision cruzada quedan registrados en el PR. Sin secretos ni datos reales.
