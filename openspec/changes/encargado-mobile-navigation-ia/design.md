# Diseño: navegación móvil de Encargado

## Contexto actual

`frontend/src/Dashboard.jsx` usa `activeSection` como selector de vista. Los predicados `homeView`, `tasksView`, `fleetView`, `inventoryView` y `mechanicsView` controlan el renderizado principal. `mobileNavigation` aporta cinco botones para Encargado y otros roles con acceso a flota, y el JSX añade además un botón Más; por eso Encargado termina con seis botones.

La rama `homeView && manager` renderiza `.manager-dashboard`, dos acciones rápidas, `.manager-stock-alert` y `.manager-dashboard-grid`. Esta última contiene `.manager-task-status`, `.manager-fleet-status` con telemetría y `.manager-inspection-status`. Las vistas de tareas, flota, bodega y mecánicos ya existen por separado y deben ser la fuente única de sus detalles.

## Mapa de navegación móvil

| Tab | ID de sección propuesto | Vista única | Estado/filtro inicial |
|---|---|---|---|
| Inicio | `inicio` | Dashboard ejecutivo de triage | Sin filtro operativo |
| OTs | `tareas` | Gestión del ciclo de vida de las órdenes | Sin filtro, salvo navegación desde KPI |
| Flota | `flota` | Vehículos, estado operativo, telemetría e inspecciones | Sin filtro, salvo navegación desde KPI |
| Bodega | `bodega` | Catálogo, movimientos y solicitudes de repuestos | Sin filtro, salvo navegación desde alerta |
| Equipo | `equipo` | Gestión de Mecánicos y su carga de trabajo | Mecánico predeterminado según comportamiento actual |

Las etiquetas visibles serán de una palabra: **Inicio**, **OTs**, **Flota**, **Bodega** y **Equipo**. El mapa específico de Encargado será estático y tendrá cinco elementos, sin añadir un botón Más. Para otros roles se conserva el mapa vigente. La navegación de escritorio puede seguir agrupada, pero sus enlaces al equipo deben resolver al mismo destino `equipo`.

El menú de cuenta del encabezado conserva Editar perfil y Cerrar sesión. No es un destino operativo ni ocupa una posición en la barra inferior.

## Contenido de Inicio

Inicio conserva el encabezado del panel con el rol activo —ya mostrado por `.user-info`— y, en el contenido, un título compacto, las acciones **+ Nueva OT / Asignar** y **+ Solicitar Repuesto**, alertas accionables y cuatro tarjetas KPI de solo resumen.

Los KPIs usan una cuadrícula 2 × 2 en móvil:

| KPI | Definición | Acción |
|---|---|---|
| OTs activas | Órdenes en estado `Pendiente` o `En_Trabajo` | Abrir `tareas` con filtro de grupo `active` (Pendiente + En_Trabajo) |
| Pendientes de aprobación | Órdenes en estado `Completada`, que para Encargado aún esperan aprobación | Abrir `tareas` con filtro `Completada` |
| Camiones en taller | Conteo actual `data.kpis.flota.enPanne`, usando el estado `panne` como la aproximación disponible en el modelo | Abrir `flota` con estado `panne` |
| Alertas | Repuestos cuyo `stock_estado` es `BAJO` o `CRITICO` | Abrir `bodega` con filtro combinado bajo/crítico |

`Aprobada` no forma parte del conteo de pendientes de aprobación. La suma de OTs activas y pendientes de aprobación no debe contar una misma OT dos veces. Si en el futuro el dominio distingue “en taller” de `panne`, el KPI deberá usar el estado de taller explícito en vez de reinterpretar panne.

La alerta se presenta como resumen navegable (por ejemplo, “X repuestos bajo o en stock crítico”), no como lista de productos. Su selección activa el mismo filtro bajo/crítico que corresponde al KPI Alertas.

## Mapeo de componentes que salen de Inicio

| Componente actual en Inicio | Destino | Tratamiento |
|---|---|---|
| `.manager-task-status`, `.manager-status-total` y `.manager-status-list` de tareas | Tab OTs (`tareas`) | Eliminar del Inicio. Mantener los filtros y el listado de órdenes en la vista existente de tareas; incluir opciones diferenciadas para Pendiente, En trabajo, Pendiente de aprobación y Aprobadas. |
| `.manager-fleet-status` y sus contadores de estado | Tab Flota (`flota`) | Eliminar del Inicio. Mantener el resumen y las listas de vehículos en la vista de Flota. |
| `.manager-fleet-telemetry`, `.manager-maintenance-list` y conteos de combustible | Tab Flota (`flota`) | Reubicar como sección de telemetría/mantenimiento dentro de Flota; no duplicarlos en Inicio. |
| `.manager-inspection-status`, `inspectionCounts` y conteo de inspecciones de referencia | Tab Flota (`flota`) | Reubicar el resumen en la vista de inspecciones junto a `DamageInspections`; no mostrar un desglose en Inicio. |
| `.manager-stock-alert` con lista de hasta cuatro repuestos | Tab Bodega (`bodega`) | Sustituir en Inicio por una alerta compacta y accionable. La lista detallada y sus filtros viven en Bodega. |
| `.manager-dashboard-heading` | Inicio | Conservar como encabezado ejecutivo, sin el desglose de módulos. |
| `.manager-quick-actions` | Inicio | Conservar ambas acciones principales; cada una navega al destino y flujo indicados abajo. |

Los componentes ya existentes de las vistas de destino no deben duplicarse para implementar los resúmenes; los KPIs solo muestran números y etiquetas breves.

## Navegación con intención de filtro

Introducir un único helper de navegación con destino y una intención opcional (por ejemplo `navigateTo('tareas', { taskStatus: 'active' })`). El helper debe:

1. aplicar el filtro correspondiente al destino;
2. actualizar `activeSection`;
3. cerrar el menú de cuenta;
4. dejar el estado de filtro visible en el control de la vista.

Las intenciones soportadas son `taskStatus` (`active` o un estado exacto), `fleetStatus` (`panne` u otro estado permitido) y `stockStatus` (bajo/crítico o sin filtro). Navegar directamente a un tab sin intención limpia el filtro anterior de esa sección para evitar un filtro oculto o inesperado. Cambiar de tab conserva la intención recién aplicada y no reescribe los filtros de otras vistas.

La pantalla OTs debe ofrecer filtros distinguibles para `Pendiente`, `En_Trabajo`, `Completada` y `Aprobada`. El filtro `active` selecciona `Pendiente` y `En_Trabajo`; no debe reutilizar el filtro actual `done`, que agrupa estados completados y aprobados.

Bodega debe aceptar el filtro seleccionado desde Dashboard y exponerlo visualmente. El filtro bajo/crítico incluye `stock_estado === 'BAJO'` o `stock_estado === 'CRITICO'`; el conteo del KPI y la lista filtrada usan la misma condición. El componente `Inventory` actualmente carga su inventario internamente: acordar un prop/control de filtro e interfaz de cambio con el Dashboard, o extraer la selección a un estado común, sin mantener dos filtros independientes.

## Acciones rápidas

- **+ Nueva OT / Asignar**: navegar a `tareas`, limpiar filtro anterior y abrir `RecordForm` para `task`.
- **+ Solicitar Repuesto**: navegar a `bodega`, limpiar filtro anterior y conservar el salto al formulario/sección de solicitudes `purchase-requests`.
- Al navegar desde una alerta o KPI no abrir un modal ni renderizar la lista dentro de Inicio.

## Estados accesibles y responsive

- En móvil, distribuir los cinco tabs en cinco columnas iguales; quitar el cálculo dinámico de una sexta columna para Encargado.
- Usar iconos existentes (`home`, `tasks`, `fleet`, `stock`, `mechanics`) y etiquetas de una palabra.
- El tab activo mantiene `aria-current="page"` y `is-active`, con contraste visible en los temas claro y oscuro.
- Los botones KPI/alerta son controles de navegación accionables por teclado, con nombre accesible que incluye el significado y el conteo.
- Mantener el espacio inferior seguro (`safe-area-inset-bottom`) y evitar que el contenido quede tapado por la barra.

## Fuera de alcance

- Cambios del Bottom Tab Bar para administrador, jefe o mecánico.
- Cambios en API o persistencia de URL.
- Cambios en permisos o datos base de `panne`, `BAJO` y `CRITICO`.
- Alteraciones a tareas, inspecciones, inventario o solicitudes fuera de la navegación y filtros necesarios.
