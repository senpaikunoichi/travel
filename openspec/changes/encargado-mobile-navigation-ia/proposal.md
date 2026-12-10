# Propuesta: navegación móvil de Encargado

## Estado

Propuesto

## Resumen

Reorganizar la navegación móvil del rol **Encargado de Taller** en cinco tabs estables: **Inicio**, **OTs**, **Flota**, **Bodega** y **Equipo**. Convertir Inicio en un dashboard ejecutivo de triage, sin tarjetas operativas extensas ni contenido duplicado de las vistas de destino. Cada KPI y alerta debe navegar a su tab y abrirlo con el filtro correspondiente.

## Problema

El `mobileNavigation` actual de `frontend/src/Dashboard.jsx` agrega Inicio, Tareas, Flota, Bodega y Mecánicos, y luego el layout añade Más: seis destinos en el Bottom Tab Bar. Además, `homeView && manager` renderiza tarjetas completas de tareas y flota, telemetría y desglose de inspecciones que compiten con sus vistas operativas.

Los accesos rápidos del panel ya cambian de sección, pero no existe un contrato único para trasladar filtros al destino. Inventario mantiene sus propios datos y no ofrece actualmente una entrada filtrada por stock.

## Cambio propuesto

- Definir para Encargado exactamente cinco tabs móviles, con etiquetas de una palabra y un destino único: Inicio, OTs, Flota, Bodega y Equipo.
- Mantener en Inicio solo el contexto del rol, las dos acciones rápidas, alertas accionables y cuatro KPIs compactos.
- Llevar el detalle de tareas a OTs; el detalle de vehículos, telemetría e inspecciones a Flota; y el inventario y solicitudes a Bodega.
- Usar Equipo como entrada a la vista existente de Mecánicos. Mantener perfil y cierre de sesión en el menú de cuenta del encabezado, no como un sexto tab.
- Hacer que la navegación desde un KPI o alerta establezca el filtro de destino antes de mostrar la vista.

## Alcance

Incluye la experiencia móvil del rol Encargado, la configuración de tabs por rol y el traspaso de filtros entre Inicio y las vistas OTs, Flota y Bodega. Los demás roles conservan su navegación actual.

No incluye cambios de permisos, nuevas API, cambios en el ciclo de vida de órdenes, ni rediseño de las vistas de administración. La navegación de escritorio puede conservar su presentación agrupada, pero debe usar los mismos destinos y filtros.

## Criterios de aceptación

1. En móvil, Encargado ve exactamente cinco tabs: Inicio, OTs, Flota, Bodega y Equipo; ningún tab adicional Más.
2. Cada tab selecciona una sola vista operativa; Equipo abre Mecánicos.
3. Inicio no contiene tarjetas de listado ni desgloses extensos de tareas, flota, combustible, kilometraje o inspecciones.
4. Los cuatro KPIs son contadores compactos: OTs activas, pendientes de aprobación, camiones en taller y alertas de stock bajo/crítico.
5. Cada KPI y alerta abre la vista de destino con un filtro visible y aplicado que coincide con el contador seleccionado.
6. La acción Nueva OT / Asignar abre OTs con el formulario de creación; Solicitar Repuesto abre Bodega y su flujo de solicitudes.
7. El tab activo se refleja con `aria-current="page"` y estado visual distinguible; cambiar de tab cierra el menú de cuenta.
