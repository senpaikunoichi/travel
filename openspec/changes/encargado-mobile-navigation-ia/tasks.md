# Tareas: navegación móvil de Encargado

## Navegación y estado de vista

- [x] Definir el mapa móvil específico de Encargado con cinco tabs (`inicio`, `tareas`, `flota`, `bodega`, `equipo`) y etiquetas cortas.
- [x] Resolver `equipo` a la vista de Mecánicos y actualizar los enlaces de navegación de escritorio que correspondan.
- [x] Retirar el botón Más de la barra inferior de Encargado; conservar perfil y cierre de sesión en el menú de cuenta del encabezado.
- [x] Refactorizar `navigate` para aceptar intenciones de filtro, aplicarlas antes de activar la sección y cerrar el menú de cuenta.
- [x] Mantener intacta la navegación y permisos de los demás roles.

## Inicio ejecutivo

- [x] Sustituir la cuadrícula `.manager-dashboard-grid` por cuatro KPIs compactos en cuadrícula móvil 2 × 2: OTs activas, pendientes de aprobación, camiones en taller y alertas.
- [x] Definir los conteos sin solapamiento: activas = `Pendiente` + `En_Trabajo`; por aprobar = `Completada`; taller = `data.kpis.flota.enPanne`; alertas = inventario `BAJO` + `CRITICO`.
- [x] Convertir cada KPI en acceso accionable al tab y filtro definido en `design.md`.
- [x] Mantener las dos acciones rápidas y conectarlas con los formularios/secciones existentes.
- [x] Reemplazar la lista de stock crítico en Home por una alerta compacta navegable a Bodega.
- [x] Eliminar de Home los listados y desgloses detallados para que no se repitan los contenidos de tabs.

## Vistas operativas y filtros

- [x] Mantener en OTs el listado, detalle, creación y filtros; mostrar por separado Pendiente, En trabajo, Pendiente de aprobación y Aprobadas.
- [x] Implementar el filtro de grupo `active` para OTs pendientes o en trabajo.
- [x] Llevar a Flota la telemetría/combustible/mantenimiento y el resumen detallado de inspecciones que hoy aparece en Home.
- [x] Pasar la intención de filtro al componente `Inventory` y mostrar solo productos `BAJO` o `CRITICO` al llegar desde Alertas.
- [x] Asegurar que conteo de alertas y lista filtrada de Bodega comparten la misma regla.

## Barra inferior y accesibilidad

- [x] Renderizar cinco columnas iguales para Encargado en móvil, sin dependencia de un botón adicional Más.
- [x] Verificar etiquetas de una palabra, iconos, foco de teclado, `aria-current` y contraste del estado activo.
- [x] Verificar safe area y que el contenido de cada vista pueda desplazarse por encima de la barra inferior.

## Criterios de aceptación y pruebas

- [ ] En viewport móvil con rol Encargado, afirmar que hay exactamente cinco botones de navegación: Inicio, OTs, Flota, Bodega y Equipo.
- [ ] Activar cada tab y comprobar que el estado activo coincide con la única vista renderizada; Equipo abre Mecánicos.
- [ ] Comprobar que Inicio no renderiza `.manager-status-card`, listas de telemetría/mantenimiento ni listados de inspecciones/repuestos.
- [ ] Con datos de prueba, verificar los conteos de los cuatro KPIs y que OTs activas excluye `Completada`/`Aprobada`.
- [ ] Desde cada KPI, comprobar destino, filtro seleccionado y resultados de filtro; cubrir el grupo Pendiente + En_Trabajo y el estado panne.
- [ ] Desde Alertas, comprobar que el filtro Bodega muestra ambos estados `BAJO` y `CRITICO`, excluye `ADECUADO` y el número coincide con el KPI.
- [ ] Comprobar que Nueva OT abre el formulario de creación en OTs y Solicitar Repuesto abre la sección de solicitudes en Bodega.
- [ ] Ejecutar las pruebas existentes de frontend y comprobar que la navegación de roles distintos a Encargado no cambia.
