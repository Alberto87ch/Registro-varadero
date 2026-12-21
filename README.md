# Team Calanova · Registro Varadero (versión operativa)

App móvil de partes de trabajo del varadero. Proyecto final de «Diseño de interfaces y apps con IA» (IEBS). Datos de ejemplo.

- `index.html`: la app (evolución del prototipo del Sprint 3).
- `config.js`: conexión con Supabase (URL y clave publishable, públicas por diseño).
- `supabase.js`: librería supabase-js 2.120.1 incluida para no depender de un CDN.
- `supabase/schema.sql`: tablas, permisos y tiempo real.
- `supabase/functions/resumen-dia/index.ts`: función que genera con Claude el resumen del día de la coordinadora.
