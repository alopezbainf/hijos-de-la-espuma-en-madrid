# 😁 Hijos de la Espuma en Madrid · Operación Las Ventas

Web para convencer al grupo de ir al **Hivernacle Pop Up Club** (Maceo Plex, Live Las Ventas, 30/01/2027).

- Web: https://alopezbainf.github.io/hijos-de-la-espuma-en-madrid/
- Estática (HTML/CSS/JS, sin build), servida por GitHub Pages.
- Inscripciones y fotos en Supabase (plan gratuito): tabla `participants` y bucket `photos`. El esquema está en `supabase.sql`.

## Moderar participantes
Supabase → proyecto `escapada-madrid` → Table Editor → `participants`: desde ahí se borra o edita una fila. Las fotos están en Storage → `photos`.
Los visitantes solo pueden leer y añadir, nunca borrar ni editar (reglas RLS).

## Editar textos
Cambia `index.html`, haz commit y push: Pages se actualiza en 1 o 2 minutos.

## Ojo
Los proyectos gratuitos de Supabase se pausan tras unos 7 días sin actividad. Si pasa, entra en el panel y pulsa "Restore": es gratis.

## Desapuntarse
Cada carta lleva una llave secreta que solo se guarda en el movil/navegador de quien la creo (localStorage). Solo ahi aparece la X para borrarla, con modal de confirmacion. En la base de datos solo se guarda el hash SHA-256 de la llave, que nadie puede leer. Si alguien se apunto desde otro dispositivo, el organizador la borra desde Supabase.

