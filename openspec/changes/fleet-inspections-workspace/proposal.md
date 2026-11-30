# Propuesta: espacio de trabajo de Flota para Encargado

## Estado

Implementado

## Resumen

Reorganizar la vista Flota del Encargado en dos pestañas internas: **Vehículos** e **Inspecciones**. Separar el directorio y estado de la flota del registro e historial de inspecciones para reducir el desplazamiento y la carga cognitiva en móvil.

## Problema

La vista actual mezcla el resumen de flota, sus vehículos, telemetría y planes de kilometraje, métricas de daños, un formulario de cuatro fotografías y el historial de inspecciones en una única página extensa. El formulario visible y su botón flotante duplican la acción principal, y los controles nativos de archivo dificultan el uso móvil.

## Cambio propuesto

- Agregar un segmented control de dos pestañas en la vista Flota.
- En **Vehículos**, mostrar KPIs seleccionables, búsqueda y tarjetas escaneables con patente, modelo, estado, combustible y última inspección.
- Permitir abrir el detalle del camión o iniciar una inspección con ese camión seleccionado.
- En **Inspecciones**, mostrar conteos de severidad, filtros de severidad y camión, y el historial sin el listado de vehículos ni la telemetría.
- Reemplazar el formulario incrustado por un modal de registro con cuatro tarjetas de carga táctiles, previsualización, progreso y acción de guardar.
- Mantener los permisos y el contrato API existentes; no tapar el contenido con la barra inferior.

## Alcance

Incluye la experiencia responsive del Encargado de Taller en Flota y el componente de inspecciones que alimenta su registro e historial. Los demás roles conservan su vista actual. No requiere cambios de backend ni de permisos.

## Criterios de aceptación

1. El Encargado puede alternar entre Vehículos e Inspecciones sin salir de Flota.
2. Los KPIs de total, activos y no activos filtran el directorio; el total muestra la flota completa.
3. Las tarjetas muestran datos compactos de combustible y última inspección, además de acceso a detalle e inspección.
4. Inspecciones presenta conteos por severidad, filtro de camión y severidad, y estado vacío cuando corresponda.
5. El registro solo aparece en un modal; las cuatro fotos usan tarjetas táctiles con vista previa y el envío se habilita al completar los campos requeridos.
6. La barra inferior y el área segura no ocultan el final del contenido en móvil.
7. El flujo conserva la ruta API, la interpretación de resultados IA y los permisos existentes.
