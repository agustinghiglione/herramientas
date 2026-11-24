# herramientas

Repositorio de las herramientas personales de Consultora Prisma.

- `herramientas_personales/` — sitio web (Node/Express) en herramientas.consultoraprisma.digital.
  La raíz abre **Mi panel** (`/crm.html`, CRM personal). También está **Análisis de datos**
  (`/analisis.html`), conectado a la planilla de Prisma.

El generador de videos de chat y la limpieza de documentos se quitaron el 31/10/2026
(siguen en el historial de git si alguna vez hacen falta).

## CRM personal (`herramientas_personales` → /crm.html)

Panel personal (página de inicio de Herramientas), con la misma contraseña (`ADMIN_PASSWORD`):

- **Hoy:** objetivos del día con checklist, piezas para publicar con todos los detalles (descripción, hashtags, stickers, link UTM y pedido para la IA, con botón de copiar), agenda personal y próximos días.
- **Semana / Mes:** calendario con el plan de Instagram, eventos personales y objetivos.
- **Subir plan:** se arrastra el Excel que arma la tarea programada de los sábados (`Prisma_calendario_instagram.xlsx`, pestaña `Esta_semana`). Carga las 7 piezas y crea solos los objetivos: publicar cada pieza, producir los reels en Flow el día anterior, crear las imágenes con IA el domingo y pasar al contador lo impositivo. Subir el mismo Excel dos veces no duplica nada.
- **Recordatorios:** se repiten cada semana (ya vienen cargados los del sábado a la mañana) y, si se configura SMTP, llega un resumen diario por mail.

Datos: `server/data/crm.json` (no se versiona; conviene hacerle backup).

### Puesta en marcha en el VPS
```bash
git pull
cd herramientas_personales
npm install            # suma exceljs y nodemailer
# opcional, para el mail diario: completar SMTP_* y CRM_MAIL_TO en .env.local (ver .env.example)
# reiniciar la app como la tengas corriendo (pm2 restart …, systemctl restart …, etc.)
```

## Clientes Maps (`/crm.html#clientes`)

Prospección del estudio contable con negocios encontrados en Google Maps. **Los datos viven en Google Sheets**
(planilla `Clientes_Maps`, pestaña `Clientes`), a través de un Apps Script propio.

- **Importar Excel:** `.xlsx` o `.csv` con una fila por negocio (columna `nombre` o `negocio` obligatoria; el resto se reconoce
  por nombre: rubro, zona, teléfono, mail, web, instagram, presencia, prioridad, gancho…). Volver a importar actualiza, no duplica.
- **Ficha de cada cliente:** datos, seguimiento (web objeto, contacto, diagnóstico), informes y muestra web, mail.
- **Copiar ficha completa:** texto listo para pegar en el chat de informes. El chat devuelve los informes, las dos imágenes
  de la muestra (compu y celular) y un bloque `json` que se pega con **Pegar resultado del chat** para completar los campos.
- **Archivos:** imágenes (png/jpg/webp) e informes (html/pdf) quedan en `server/data/clientes/<id>/`. Al subir el primero se crea
  una página pública para el cliente, `/informe/<código>`, con la muestra, los informes y los botones al diagnóstico y a la agenda.
- **Mail:** se envía desde la casilla de Prisma con la Mail API de Hostinger, con las imágenes de la muestra dentro del mail
  y un botón al informe. **Armar borrador** propone un texto; siempre se revisa antes de enviar.
- **Respuestas:** cada `MAIL_REVISAR_MIN` minutos se revisa la bandeja. Si el cliente contestó, pasa a *Respondió* y la respuesta
  se clasifica (Interesado / No interesado / Revisar). Si es claramente de interés, se le contesta solo en el mismo hilo con el link
  de agenda (`AGENDA_URL`), una vez. Ante la duda no se manda nada: queda para revisar a mano.
- **WhatsApp:** para quien no tiene mail, el mismo texto se copia o se abre en WhatsApp.

### Puesta en marcha
1. Instalar `google-apps-script/clientes_maps.gs` en Apps Script (instrucciones en el encabezado del archivo).
2. Completar en `.env.local` las variables de la sección "Clientes Maps" de `.env.example`
   (`CLIENTES_SCRIPT_URL`, `CLIENTES_SCRIPT_CLAVE`, `MAIL_API_TOKEN`, `AGENDA_URL`, …).
3. `git pull` y reiniciar la app (no hay dependencias nuevas).
4. Hacer backup también de `server/data/clientes/` (imágenes e informes).

### Agenda de reuniones (`google-apps-script/agenda_prisma.gs`)
Corre en la cuenta consultoraprismadigital@gmail.com, dueña de la página de reservas de Google Calendar.
Cada 5 minutos: confirmación con la marca Prisma al cliente que reservó, recordatorios 24 h y 30 min antes,
cliente de la planilla a "Reunión agendada" y registro en la pestaña "Reuniones". Instalación en el encabezado del archivo.
El link de la página de reservas va en `AGENDA_URL` del `.env.local`.

## Publicación automática (`/crm.html#publicaciones`)

El servidor publica en **Instagram y en la página de Facebook** con la API oficial de Meta lo que el equipo deja aprobado
en la carpeta de contenido de Drive, y muestra el estado de cada pieza en el panel.

### Cómo se ordena la carpeta de Drive
```
Contenido/
  2026-11-30 semana/                  una carpeta por semana (empieza con la fecha del lunes)
    2026-12-01 19.00 reel cuotas/     una carpeta por pieza: FECHA HORA TIPO tema
      01.mp4                          reel: un video · post: una imagen · carrusel: 01.jpg…10.jpg · historia: una imagen o un video
      texto.txt                       descripción de Instagram (obligatoria, salvo en historias)
      facebook.txt                    opcional: descripción distinta para Facebook
      redes.txt                       opcional: "instagram" o "facebook" si va a una sola red
    aprobado/                         la socia mueve acá lo que aprueba
    publicado/                        el servidor mueve acá lo que ya salió
```
- **TIPO:** `reel`, `post`, `carrusel` o `historia`. **HORA:** `19.00` o `1900` (Windows no acepta `:`), hora de Argentina.
- Solo se publica lo que está en `aprobado/`. Cada 5 minutos el servidor revisa y publica lo que ya llegó a su hora.
- Si pasaron más de 6 h de la hora prevista, ya no sale sola: queda **Venció la hora** y se publica con el botón del panel.
- Las imágenes se pasan a JPEG (Instagram no acepta PNG). Los archivos se bajan de Drive abriendo el link unos segundos y cerrándolo enseguida.
- Si falla una red, se reintenta solo esa (hasta 3 veces, cada 15 min) y se avisa por Discord.
- **Historias:** la API no pone stickers (enlace, preguntas): las historias con sticker se siguen subiendo a mano.

### Puesta en marcha
1. Instalar `google-apps-script/contenido_drive.gs` en la cuenta consultoraprismadigital (pasos en el archivo).
2. Meta: crear una app en developers.facebook.com (tipo "Empresa"), agregar Instagram API y Facebook Login para empresas,
   y generar un **token de página** con los permisos `instagram_basic`, `instagram_content_publish`, `pages_show_list`,
   `pages_read_engagement` y `pages_manage_posts` (lo ideal: un usuario del sistema en Meta Business, cuyo token no vence).
   Cargar `META_PAGE_TOKEN`, `META_PAGE_ID` y `META_IG_USER_ID` en `.env.local`.
3. Discord: en el canal, Integraciones → Webhooks → Nuevo webhook → copiar la URL en `DISCORD_WEBHOOK_URL`.
4. En el servidor: `git pull`, `npm install` (se agrega **sharp** para convertir imágenes) y `pm2 restart herramientas`.
