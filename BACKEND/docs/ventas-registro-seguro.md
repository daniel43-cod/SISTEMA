# Registro de ventas: despliegue y reglas

## Cambio de esquema pendiente

El script docs/postgresql.md está preparado pero NO fue ejecutado. Antes de desplegar este código, revisar el esquema real, respaldar y aplicar ese script con autorización del responsable. La nueva API depende de venta_operacion y de detalle_venta.costo_unitario_venta. No arrancar este cambio contra la base anterior esperando que EF la actualice automáticamente.

## Reglas confirmadas

- Administrador y vendedor pueden dar descuentos; deben conservar el permiso de vender.
- Solo EFECTIVO. Crédito sin límite y pago parcial o cero permitidos.
- El estado del cliente no bloquea una venta.
- Marca, categoría y presentación deben estar activas.
- Sin costo promedio positivo no se permite vender.
- El importe final de CADA línea debe superar estrictamente el costo promedio multiplicado por las unidades base. Costo Q100, precio Q120: descuento Q19 válido; Q20/Q21 inválidos.
- Descuento es un importe por línea, no un porcentaje ni descuento por unidad. Se conserva el significado del DTO anterior.
- Descuentos y pagos admiten hasta dos decimales. Sin redondeo silencioso de esos importes.

## Endpoints y compatibilidad

POST /api/Venta/crear exige id_operacion (UUID). Conservar la misma clave y el mismo contenido en un reintento. Devuelve id_venta, id_operacion, subtotal, descuento, total, monto_pagado, saldo_pendiente y fecha_venta. Repeticiones de otra identidad o contenido producen 409. La restricción de clave única protege también múltiples instancias; ante conflicto transaccional, consultar o reintentar con la MISMA clave. No hay reintentos automáticos.

GET /api/Venta/listar admite pagina, tamanoPagina (máximo 100), desde y hasta. GET /api/Venta/catalogo admite pagina y tamanoPagina (máximo 100). Se conserva la respuesta como lista, ahora paginada. El frontend se adaptó para enviar claves, cargar páginas de catálogo y navegar el historial. Mantiene la misma clave al recuperar una petición incierta. El catálogo excluye presentaciones inactivas y productos sin costo válido o margen positivo.

No se ejecuta ninguna certificación. El esquema fiscal y su integración siguen pendientes del certificador.

## Transacción, detalle e históricos

Se mantiene el bloqueo del turno y aislamiento Serializable. Las lecturas de productos y presentaciones son por lote; inventario, cliente nuevo, venta, clave idempotente, pago y movimiento se confirman juntos. Los errores inesperados salen sin trazas y llevan traceId. Se aplica rate limit por identidad y límite al cuerpo HTTP. Cancelación propagada en registro, edición y abono.

La creación guarda precio, unidades descontadas, costo unitario y ganancia. El detalle consulta el precio guardado. No se rellenan datos históricos usando precios actuales: los registros antiguos con precio/unidades/costo faltantes requieren revisión y no se modifican automáticamente. Edición reutiliza las reglas y el bloqueo para evitar saltarse la validación por otro endpoint. No se implementan anulaciones ni devoluciones en esta corrección.

El abono actualiza monto_pagado, saldo_pendiente y estado dentro de su transacción, y registra EFECTIVO. La clave idempotente añadida cubre la CREACIÓN de la venta, no los abonos independientes; estos no deben reintentarse automáticamente tras un resultado incierto.

## Verificación

Las pruebas de tests/Ventas.Checks usan SQLite temporal y no cargan appsettings ni la cadena de conexión del negocio. Comprueban cálculo, reglas de costo/margen, inventario, pago parcial, idempotencia, reversión y errores seguros. Validar además concurrencia y script en PostgreSQL de pruebas antes de producción: SQLite no reproduce bloqueos ni deadlocks de PostgreSQL.

No hay un máximo de detalles al crear o editar una venta; se exige al menos una línea válida. El límite de tamaño HTTP de 128 KiB sigue vigente y no equivale a un número fijo de detalles.

## Edición de ventas sin pagos
GET /api/Venta/edicion/{idVenta} devuelve cliente, receptor fiscal, observación, líneas originales (incluidas unidades históricas y composición de surtidos) y puedeEditar/motivoBloqueo. Administradores pueden acceder a cualquier venta; vendedores únicamente a las propias, conservando el permiso Vender. El formulario se abre desde el lápiz del detalle en Ventas.
PUT /api/Venta/modificar/{idVenta} rechaza con 409 si monto_pagado es positivo o existe un pago positivo, incluido pago inicial. Se mantiene la protección de documento FEL: no se edita mientras exista uno, incluso si está en proceso o pendiente de confirmar. La transacción serializable toma el bloqueo de caja y la fila de venta antes de comprobar pagos/FEL y antes de restaurar inventario.
El editor permite elegir otro cliente existente, agregar/quitar productos, cambiar cantidades, descuentos y composición de surtidos. Reutiliza los precios vigentes y validaciones del cálculo de ventas; no crea otra venta ni registra pagos. Las unidades originales se restauran y se descuentan las nuevas dentro de la misma transacción. Una validación fallida revierte la operación. No requiere migración. Las comprobaciones de ventas y surtidos usan bases SQLite temporales; no alteran la base del negocio.
