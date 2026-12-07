# Reddit

Vigile subreddits en Gladys: cada mensaje nuevo puede lanzar una escena, y un widget del panel muestra los últimos mensajes. El equivalente en Gladys de la integración «Reddit» de Home Assistant.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Reddit** y haga clic en **Instalar**.
3. Espere a que el contenedor arranque: la integración aparece en la lista.

## Crear una aplicación de Reddit

Reddit solo responde a aplicaciones registradas. Es gratis y se tarda un minuto:

1. Inicie sesión en Reddit y abra [reddit.com/prefs/apps](https://www.reddit.com/prefs/apps).
2. Pulse **create another app…** (o **are you a developer? create an app…**).
3. Póngale un nombre (por ejemplo `gladys`), elija el tipo **script** y cualquier URI de redirección, por ejemplo `http://localhost:8080`.
4. Pulse **create app**. El **ID de cliente** es la cadena que aparece bajo «personal use script»; el **secreto** está junto a «secret».

El uso de la API de Reddit está sujeto a las [condiciones de la API de datos de Reddit](https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki).

## Configuración

Abra la pestaña **Configuración** de la integración:

- **ID de cliente** y **Secreto de cliente**: los de la aplicación creada arriba.
- **Nombre de usuario** y **Contraseña** (opcionales): déjelos vacíos para leer los subreddits públicos solo como aplicación. Indique la cuenta propietaria de la aplicación para leer en su nombre, por ejemplo un subreddit privado del que es miembro. Las cuentas con verificación en dos pasos no son compatibles.
- **Subreddits**: los nombres separados por comas, con o sin `r/` (por ejemplo `homeautomation, es`).
- **Ordenar mensajes por**: `Nuevos` (por defecto) capta cada mensaje; `Populares`, `Mejores`, `En ascenso` y `Polémicos` solo ven los mensajes que entran en su lista.
- **Mensajes leídos por subreddit** (1 a 100, 10 por defecto): auméntelo para un subreddit muy activo, para que ningún mensaje se pierda entre dos comprobaciones.
- **Intervalo de comprobación** (60 a 3600 segundos, 300 por defecto).

Guarde y pulse **Probar la conexión**: la integración indica qué subreddits puede leer. Su estado también aparece en la pantalla de configuración (credenciales rechazadas, Reddit inaccesible…).

## Dispositivos

Abra la pestaña **Descubrir**: se puede añadir un dispositivo por subreddit (`r/<nombre>`). Cada uno tiene tres funciones de texto: el título del **último mensaje**, su **autor** y su **enlace**.

La primera comprobación de un subreddit solo toma nota de sus mensajes actuales: los siguientes son los mensajes nuevos. Lo que la integración ya ha visto se guarda en su volumen de datos: un reinicio ni repite los mensajes antiguos ni pierde los publicados mientras tanto.

## Escenas y paneles

- **Disparador «Nuevo mensaje de Reddit»**: lanza una escena con cada mensaje nuevo. Filtro opcional: el subreddit. Variables disponibles para las acciones: subreddit, título, autor, enlace al mensaje, enlace compartido, texto, flair, puntuación, comentarios — por ejemplo para enviarse «Nuevo mensaje en r/{{subreddit}}: {{title}}».
- **Acción «Leer el último mensaje de Reddit»**: lee el mensaje más reciente de un subreddit y entrega a las acciones siguientes su título, autor, enlaces, puntuación, comentarios y fecha, además de «mensaje encontrado» para usar en una condición.
- **Widget «Últimos mensajes de Reddit»**: los últimos mensajes de todos sus subreddits (o del elegido en los ajustes del widget), con su puntuación; toque un mensaje para leer su texto y abrirlo en Reddit. El botón **Comprobar** lee los subreddits de inmediato.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad de Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-reddit/issues).
