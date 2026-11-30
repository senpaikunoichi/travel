# Propuesta: espacio de trabajo de Bodega para Encargado

## Estado

Implementado

## Resumen

Reorganizar Bodega en tres sub-pestañas: **Inventario**, **Compras** y **Reportes**. Mantener el catálogo y los reportes existentes, y mover el alta de productos y las solicitudes de compra a flujos compactos y accesibles.

## Problema

La vista actual presenta catálogo, formularios, solicitudes e informes en un solo flujo vertical. Los controles de ingreso ocupan demasiado espacio, las imágenes fallidas no tienen un fallback oscuro y el selector nativo de fotos de compra ofrece una experiencia poco clara en móvil.

## Cambio propuesto

- Agregar un segmented control accesible para Encargado y mantener montados los paneles para conservar su estado al navegar.
- En **Inventario**, incluir búsqueda, filtros de stock con contadores, tarjetas compactas y un menú de ingreso con captura/IA o ingreso manual.
- Mostrar un thumbnail oscuro con icono de repuesto cuando falte la imagen o esta no cargue.
- Proporcionar acciones de pedir, editar y ajustar stock desde cada tarjeta.
- En **Compras**, mostrar una acción principal para abrir un modal de nueva solicitud, con preselección opcional del repuesto y carga de foto estilizada; filtrar solicitudes por estado.
- En **Reportes**, conservar las exportaciones y los cuatro acordeones, con indicadores de apertura de alto contraste.
- Mantener permisos, rutas API y el espacio inferior seguro para la barra de navegación.

## Alcance

Incluye la experiencia responsive de Bodega para Encargado de Taller. Los demás roles conservan su flujo actual. No requiere cambios de backend ni de permisos; cualquier ajuste de stock usará las rutas existentes de ingreso de inventario.

## Criterios de aceptación

1. Encargado alterna entre Inventario, Compras y Reportes sin salir de Bodega ni perder el estado de los paneles.
2. Búsqueda y filtros de inventario funcionan y los chips muestran sus conteos.
3. La acción de ingresar repuesto ofrece captura/IA o ingreso manual sin ocupar el espacio del catálogo.
4. Las tarjetas muestran stock actual/mínimo, estado visual, fallback de imagen y acciones para pedir, editar o ingresar stock.
5. Las solicitudes se crean desde un modal, permiten preseleccionar un repuesto y filtrar por Pendientes, Aprobadas y Recibidas.
6. Reportes conserva filtros, resumen, detalle, historial y exportación; los acordeones tienen indicadores legibles en tema oscuro.
7. El contenido final permanece accesible por encima de la barra inferior en móvil.
8. Los demás roles, permisos y contratos API existentes no cambian.
