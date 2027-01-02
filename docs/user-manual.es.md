# Manual de usuario de nex-note

Actualizado: 2027-01-02. Este manual describe las funciones de usuario disponibles actualmente en nex-note. Los atajos de teclado y raton estan documentados por separado en [keyboard-shortcuts.md](./keyboard-shortcuts.md).

Idiomas: [Deutsch](./user-manual.md), [English](./user-manual.en.md), [Français](./user-manual.fr.md), [Español](./user-manual.es.md), [中文](./user-manual.zh.md).

## Que es nex-note

nex-note es un editor MusicXML para flujos de trabajo cercanos a MuseScore. Puedes importar partituras, editar la notacion en el navegador, pedir cambios al asistente AI, reproducir la partitura y exportar a MXL, ABC, paquetes de practica o proyectos nex-note.

## Inicio y archivos

| Funcion | Descripcion |
| --- | --- |
| Nueva partitura | Crea una partitura vacia. |
| Elegir plantilla | Abre el dialogo con instrumentos, plantillas y metadatos. |
| Abrir archivo | Importa un archivo local. |
| Arrastrar y soltar | Carga archivos en la zona de subida. |
| Archivos recientes | Reabre archivos importados recientemente. |
| Biblioteca | Abre partituras guardadas localmente. |

Formatos admitidos: `.musicxml`, `.xml`, `.mxl`, `.abc`, `.pdf`, `.mscz` y `.mscx`, GuitarPro (`.gp`, `.gp3`, `.gp4`, `.gp5`, `.gp6`, `.gpx`, `.gtp`), Capella (`.cap`, `.capx`), Power Tab (`.ptb`), MEI, Overture (`.ove`) y proyectos `.nxn`. La importacion PDF necesita Audiveris; un PDF de varias paginas se lee completo y, si eso falla, se importa la primera pagina con un aviso. Las paginas sin pentagramas, como una portada, se omiten y el aviso las nombra. Los archivos de Sibelius, Finale y Dorico deben exportarse antes como MusicXML. MSCZ, GuitarPro, MIDI y algunos exports usan MuseScore CLI.

## Crear una partitura

| Area | Funciones |
| --- | --- |
| Instrumentos | Buscar, filtrar por familia, agregar, quitar y reordenar. |
| Plantillas | Empezar desde conjuntos predefinidos. |
| Informacion | Titulo, subtitulo, compositor, autor de la letra, copyright, tonalidad, compas y unidad de pulso. |

El orden de instrumentos seleccionado define el orden de pentagramas.

Sin el raton: escribe un nombre y pulsa `Enter`, una vez por instrumento. `Enter` en el campo vacio pasa al titulo, `Tab` va de campo en campo y `Cmd/Ctrl+Enter` crea la partitura. En la ventana de instrumentos de una partitura abierta, las flechas eligen una fila, `Enter` la sustituye, un nombre escrito añade un instrumento detras, `Alt` con una flecha la mueve y `Cmd/Ctrl+Enter` aplica.

La lista tiene teclados, cuerdas, maderas del flautín al contrafagot, cuatro saxofones, metales, voces, guitarras y bajos con y sin tablatura, cuerda pulsada y percusión, entre ellos clavecín, celesta, arpa, corno inglés, clarinete bajo, fliscorno, bombardino, timbales, vibráfono y marimba. **Voz** es un cantante sin registro concreto; la lead sheet la usa. Los instrumentos transpositores suenan bien desde la primera nota, y una partitura nueva termina con una barra final.

Una anacrusa es el compás 0: no lleva número en la página, y el primer compás completo es el compás 1, en la página, en la barra de estado, en los diálogos, en la búsqueda y para el asistente AI.

La línea **Copyright** del diálogo aparece al pie de la primera página, en la vista de página, en la impresión y en el PDF. Después se cambia en el modo Layout, en **Título y encabezado**, o en el Inspector, junto a los datos de la partitura. Se escribe en el archivo MusicXML.

## Espacio principal

| Area | Proposito |
| --- | --- |
| Vista de partitura | Notacion renderizada, seleccion, navegacion, objetivos fantasma y cursor de reproduccion. |
| Barra de notacion | Undo/redo, reproduccion, tempo, metronomo, note input, lead mode, transposicion por arrastre y limpieza de layout. |
| Barra de entrada | Duraciones, alteraciones, articulaciones, voces, insertar/sobrescribir, acordes, silencios, copiar/pegar/borrar. |
| Paleta de edicion | Seleccion, transposicion, articulaciones, dinamicas, ligaduras y barras. |
| Panel lateral | AI, Biblioteca e Inspector; se puede plegar. |
| Controles inferiores | Navigator, Find/Go to, zoom y modo de vista. Dos dedos en el panel táctil, o `Cmd/Ctrl` y la rueda, amplían en el puntero. `Cmd/Ctrl` con `+`, `-` y `0` funciona donde no se escribe texto. |

## Modos, paneles y ajustes

- **Pantalla de inicio**: partitura nueva, abrir archivos (tambien arrastrandolos) y la biblioteca con las partituras recientes, todas las partituras, los favoritos (estrella), las plantillas y la papelera.
- **Escribir** muestra las paletas. **Diseno** muestra las paginas, a la izquierda el navegador con una imagen de cada pagina y a la derecha papel, orientacion, margenes, tamano de los pentagramas, distancia entre ellos y encabezado. La barra muestra u oculta los margenes y los saltos. `Quitar todos los saltos` quita todos los saltos de linea y de pagina; un solo deshacer los recupera. Al 100 % la partitura tiene el tamano de la impresion, como en MuseScore.
- **Reproduccion** muestra el mezclador: silencio, solo y volumen en dB por parte, un medidor de nivel y el volumen general. El boton de bucle repite los compases seleccionados, o toda la partitura. **Salida MIDI**, al final del mezclador, hace sonar las partes en un DAW o un sintetizador, con un canal y un mapa de expresion por parte: [midi-output.md](./midi-output.md) (en ingles).
- **Exportar** reune impresion y PDF, MusicXML, ABC, paquete de practica y guardado. La app de escritorio escribe el PDF ella misma; en el navegador y en el iPad lo guarda el dialogo de impresion.
- La **rueda dentada** abre los ajustes: general (idioma, teclado), entrada de notas, reproduccion, atajos y asistente de IA (conexion, proveedor, claves, modelos). Un cambio se aplica al momento.

## Idioma y ayuda

El selector de idioma esta en los ajustes, en **General**. nex-note admite Deutsch, English, Francais, Espanol y 中文. El idioma elegido se guarda localmente, se restaura al abrir la app de nuevo y actualiza la interfaz sin recargar. El enlace **Manual** abre el manual correspondiente al idioma seleccionado.

Todas las ventanas, indicaciones y mensajes del editor aparecen en el idioma elegido. Tambien la barra de menus de la app de escritorio y los nombres de las partes de una partitura nueva. Una partitura abierta conserva sus nombres.

En el mismo lugar esta el selector **Atajos de teclado** para quien viene de otro programa: `Nex Note` (por defecto, cercano a MuseScore), `MuseScore 4`, `Sibelius (keypad)`, `Sibelius (laptop)`, `Finale (Simple Entry)` y `Finale (Speedy Entry)`. Un preset da a las teclas de la entrada de notas y de las ordenes habituales el significado que tienen en el otro programa; los demas atajos no cambian. Con los presets de Sibelius, `F8` a `F12` cambian el teclado numerico a otros signos y `F7` vuelve atras; con Finale, una letra despues de `Alt/Option+A` pone la articulacion. Un pequeno panel abajo a la derecha muestra entonces que hace cada tecla. `MuseScore 4` da a `I` (instrumentos), `Cmd/Ctrl+D` (dinamica), `Shift+ArrowUp/ArrowDown` (seleccion al pentagrama siguiente) y `F10` (mezclador) el significado que tienen alli. La eleccion se guarda por dispositivo; los tooltips muestran las teclas del preset elegido. Detalle: [keyboard-shortcuts.md](./keyboard-shortcuts.md).

## Seleccion y navegacion

Las flechas izquierda y derecha van de acorde en acorde; `Alt/Option+Flecha arriba/abajo` recorre las notas de un acorde.

Un clic en una nota selecciona y toca todo lo que empieza en ese punto del pentagrama, tambien la otra voz; otro clic en una de esas notas selecciona solo esa. Un doble clic en un acorde cifrado, una silaba, el titulo, el subtitulo o el compositor abre un campo en el mismo lugar. Un clic en un texto, una silaba, una digitacion, una marca de ensayo, un tempo, un segno o una coda selecciona solo ese signo, y `Delete` lo quita. Un doble clic en un texto, una expresion, una marca de ensayo o un tempo, o `Enter` cuando esta seleccionado, lo abre para otras palabras; un campo vacio lo quita. Clic en espacio vacio limpia la seleccion. `Shift+Click` marca todo desde la ultima nota hasta esta y `Cmd/Ctrl+Click` agrega o quita notas. Las flechas izquierda/derecha navegan por notas; `Shift+Flecha` extiende seleccion; `Cmd/Ctrl+Flecha izquierda/derecha` salta por compas; `Alt/Option+Flecha arriba/abajo` navega verticalmente entre voces o pentagramas en el mismo tiempo.

Un clic entre las notas de un compas, o en una linea del pentagrama, selecciona el compas. Una nota arrastrada arriba o abajo toma la altura de la linea, con la alteracion que rige alli.

`Editar > Seleccionar hasta…`, tambien en el menu contextual y en el iPad junto a la nota elegida, selecciona un pasaje sin teclas: despues haz clic en la ultima nota o el ultimo compas. `Escape` cancela.

Find/Go to se abre desde abajo o con `Cmd/Ctrl+F` y acepta objetivos como numeros de compas o `p2`.

**Actualizaciones** (Mac y Linux): si aceptas la busqueda de actualizaciones, una barra en la parte inferior de la ventana avisa de una version nueva. Permanece hasta que actualices o elijas **Más tarde**, que la oculta un dia o hasta el proximo inicio. Nada se descarga sin tu clic.

## Entrada de notas

Activa Note Input con `N` o el boton de la barra.

### Pantalla tactil e iPad

Sin lapiz hay dos maneras de escribir una nota, ambas con la duracion elegida sobre las teclas:

- **Teclas**: el piano bajo la partitura escribe en el cursor y suena al instante. Los dedos que tocan a la vez forman un acorde; **Acorde** anade cada tecla siguiente a la ultima nota. `♭`, `♮` y `♯` valen para la tecla siguiente: dan nombre a una tecla negra y alteran una blanca. Las flechas junto a las teclas cambian de octava, las de arriba mueven el cursor y **Última nota** retira la ultima entrada.
- **Dedo en el pentagrama**: mantenlo un momento y una lupa sobre el dedo muestra la nota. Desliza hasta la altura y el tiempo y levanta: solo entonces se escribe. Un segundo dedo la suelta.

**Manuscrito** en la misma barra (en el ordenador, en el Command Center: **Escribir a mano**) abre debajo de la partitura una ventana de escritura con compases grandes que no se mueven mientras escribes. Los compases con musica la muestran, los demas estan vacios.

- Escribe con el lapiz, el raton o un dedo mientras no se use un lapiz. Tras una breve pausa, las notas leidas aparecen sobre tu tinta. Cada compas se lee siempre entero: puedes anadir despues una plica, un puntillo o una barra. Los trazos rojos no se han podido leer.
- **En un compas con musica**, un puntillo, una raya sobre una nota o una nota escrita cambia lo que hay, como se describe abajo para la pagina. El puntillo toma su tiempo de la nota o el silencio siguiente.
- **Toca una nota**, escrita o ya existente, para cambiar su valor, altura o alteracion, convertirla en slash o silencio, o borrarla. Toca un acorde para teclearlo.
- **Automático**, **Notas** y **Slashes** indican que escribes. Con **Slashes** todo lo que tiene cabeza es un slash ritmico.
- La flecha retira el ultimo trazo o cambio, y un zigzag largo sobre la tinta la borra.
- **Insertar** escribe tus cambios en la partitura como un solo paso. Un compas demasiado largo se indica y hay que corregirlo antes; uno corto se completa con silencios y los compases sin tinta quedan igual. El ultimo compas sigue a la vista, y al final de la partitura se anaden compases nuevos.

**Escribir en la página** en esa ventana escribe directamente en la partitura y sirve para corregir. Los pentagramas se muestran mas grandes entretanto, un dedo desplaza y dos dedos amplian. Una pausa corta termina lo escrito, que es un solo paso al deshacer.

- **En un compas vacio** escribe notas con plicas, corchetes o barras, silencios, alteraciones, puntillos y slashes ritmicos. Los acordes como `Bb7` van encima del pentagrama; `(#11)` detras de uno lo completa, y `C△7` o `Cj7` pasa a ser `Cmaj7`. Tambien puedes escribir primero las cabezas y despues plicas, corchetes o barras. Lo que escribes seguido va seguido, tambien despues de un silencio escrito a mano. Quedate entre las barras de compas.
- **En musica existente**, una raya o un garabato sobre una nota, una alteracion o un acorde lo borra. Una cabeza a otra altura mueve la nota, una nota o un grupo escrito sustituye lo que hay, y una barra entre dos plicas acorta las notas.
- **Un puntillo** toma su tiempo de la nota siguiente, que se acorta y se queda. Al final del compas el valor sigue en el siguiente con una ligadura y sustituye alli la musica de los primeros tiempos.

`Escape` descarta lo que aun no se ha leido; si no, termina el modo. Todavia no funciona en tablatura, en pentagramas de bateria ni para el ritmo de los grupos irregulares. Todo se lee en el dispositivo; no se envia nada.

Un toque lleva el cursor a la nota o el silencio mas cercano, deslizar desplaza y dos dedos amplian o mueven la pagina; nada de eso escribe. En cuanto se usa un lapiz, solo escribe el lapiz y los dedos desplazan; **Escribir con los dedos** vuelve atras. **Signos** sale de la entrada de notas y abre las paletas.

La app del iPad funciona sin el ordenador. Cada exportacion abre el menu para compartir: guardar en Archivos, AirDrop, Mail. La impresion abre el dialogo con el papel de la partitura. Abre `.musicxml`, `.xml`, `.mxl`, `.abc` y `.nxn`; los PDF, las imagenes, los archivos de MuseScore y los demas los convierte nex-note en el ordenador. El asistente cumple ordenes sencillas como "transponer a sol mayor", "quitar todas las dinámicas" o "tempo 90"; lo que necesita un proveedor de IA necesita el ordenador.

### Teclado y raton

| Funcion | Descripcion |
| --- | --- |
| Duraciones | `1` a `9` seleccionan de semifusa a longa; `8` es breve/doble redonda y `9` es longa. |
| Puntillo | `.` activa/desactiva duracion con puntillo. |
| Alturas | `A` a `G` introducen o cambian notas. |
| Silencios | `R` o `0` inserta un silencio. |
| Repetir | `R` repite la ultima nota si ya hubo entrada previa. |
| Voces | Barra o `Cmd/Ctrl+Alt/Option+1...4`. |
| Estándar o Reemplazar | `I` o el botón de la barra cambia el modo de entrada; `Cmd/Ctrl+I` elige Estándar, `Cmd/Ctrl+Shift+I` Reemplazar. |
| Acordes | Chord Input o `Shift+A...G` agrega notas al acorde. |
| Alteraciones | Bemol, natural, sostenido, doble bemol y doble sostenido se aplican una sola vez a la siguiente entrada de altura valida. |
| Enarmonia | `J` recorre las escrituras enarmonicas usuales sin cambiar el sonido. |
| Insertar en cursor | `Cmd/Ctrl+Shift+A...G` inserta una nota en el cursor; la música que sigue avanza con sus acordes y signos. |
| Octavas | `Shift+Flecha arriba/abajo` o `Cmd/Ctrl+Flecha arriba/abajo`. |

La nota fantasma muestra donde caera la siguiente nota. Un clic en una cabeza de nota da a la nota, o a todo el acorde, el valor elegido; la altura se mantiene. `Shift` prefiere insertar; `Alt/Option` prefiere acorde.

Amplificador de guitarra por USB: `MIC REC` detecta la altura desde cualquier entrada de audio. Un amplificador conectado por USB, como el Positive Grid Spark MINI o el REACTOR 50, aparece como una entrada de audio normal. Mientras `MIC REC` esta activo, elige a su lado el perfil de entrada `Amplificador de guitarra · USB`. El perfil desactiva el control automatico de ganancia para la senal de linea, elige `Guitar · written +8va` y detecta hasta si1 (B1) para afinaciones drop y guitarras de siete cuerdas. Si exactamente una entrada lleva "Spark" en su nombre, se elige automaticamente y la barra muestra `Amplificador encontrado`; si no, elige el amplificador una vez en la lista de entradas. Esa eleccion y el perfil se recuerdan. Con este perfil cada ataque escribe una nota: la misma nota pulsada otra vez se escribe de nuevo sin silencio, un hammer-on, pull-off o slide a otra nota tambien se escribe, y una nota sostenida se escribe una sola vez. Los sonidos a una octava, una duodecima o una quinta de la nota que suena cuentan como sus armonicos hasta el siguiente ataque, asi que un paso legato de exactamente una quinta u octava debe pulsarse. Un ataque suave que no al menos duplica el nivel, sobre todo con presets muy comprimidos o distorsionados, y las notas que entran sin ataque (volume swells) no se escriben. Los avisos de nivel juzgan la nota mas fuerte de los ultimos 1,5 segundos: `Input too low` indica que las notas quedan por debajo de −60 dBFS, `Input too high` que la senal USB llega a fondo de escala. `Concert pitch` sigue disponible y `Guitar · written +8va` tambien funciona con el perfil de microfono.

Acordes por el amplificador: con el perfil `Guitar amp · USB` el selector de reconocimiento ofrece `Strummed chord` junto a `Single notes` y `Build chord`; `Alt/Option+C` recorre los tres. En este modo un acorde rasgueado de hasta seis notas se escribe de una vez y el cursor avanza; las notas sueltas se siguen escribiendo una a una. La deteccion espera cerca de un cuarto de segundo tras el rasgueo. El bajo y toda nota que no sea un armonico de una cuerda mas grave se leen con fiabilidad; una duplicacion a la octava o a la duodecima puede faltar, y en un acorde completo un armonico puede aparecer como nota adicional en una octava superior. Un sonido limpio se lee mejor que uno distorsionado. Solo se ha comprobado con senales sinteticas, no con un amplificador real.

Con la entrada de notas activa, el panel de entrada aparece arriba en el inspector: voz, altura (las flechas la cambian un semitono), valor, articulacion y trino de la nota en el cursor. La linea **MIDI** muestra si hay un teclado conectado y abre sus ajustes y la grabacion. **Teclado** al pie de la ventana (tambien en el menu `Ver`) muestra teclas de piano bajo la partitura. Las teclas de las notas seleccionadas estan coloreadas; un clic escribe la nota, y fuera de la entrada solo se oye.

## Altura, alteraciones y duracion

Selecciona una nota y usa `A` a `G`, los botones de altura, flechas o paleta. `Flecha arriba/abajo` transpone por semitonos. `Q/W` reducen o duplican la duracion; `Shift+Q/W` lo hacen respetando valores con puntillo. Las alteraciones estan en la barra; `-` bemol, `=` natural, `+` sostenido, `Alt/Option+-` doble bemol y `Alt/Option+=` doble sostenido.

En Note Input, una alteracion armada se consume solo despues de introducir correctamente la siguiente nota. La altura alterada continua para la misma letra y octava del pentagrama hasta la barra de compas, incluso entre voces; otra octava y el compas siguiente tienen contexto independiente. El signo escrito se conserva por separado en MusicXML, Copy/Paste, notation/TAB y Undo/Redo.

Una nota conserva el valor escrito, empiece donde empiece, como en MuseScore: una negra despues de una corchea sigue siendo una negra. Solo se divide y se liga en la barra de compas o al final de un grupo irregular. Un silencio escrito tambien conserva su valor; los silencios que completan el compas siguen los tiempos.

Pulsa `J` repetidamente para recorrer las escrituras enarmonicas de una nota, acorde o rango sin cambiar MIDI, identidad, seleccion, ligaduras ni digitacion TAB. Con el teclado QWERTY activo, `J` sigue siendo la tecla de La sostenido. Para una alteracion escrita explicitamente, usa Edit Palette → Accidentals o el Inspector para marcarla como cortesia y elegir sin cierre, parentesis redondos o corchetes. La altura no cambia y MusicXML, Copy/Paste, notation/TAB y Undo/Redo conservan la presentacion. La deteccion automatica sigue pendiente.

En pantalla, las notas que un instrumento no puede tocar son rojas y las que solo alcanza un buen intérprete son verde oliva, con las tesituras y los colores de MuseScore. La barra de estado dice `demasiado grave` o `demasiado agudo` junto a la altura de la nota seleccionada. La impresión y el PDF quedan en negro. Solo se juzgan las partes cuyo nombre es el de un instrumento de la lista; las cuerdas al aire de una tablatura cuentan dentro de la tesitura. **Colorear las notas fuera de la tesitura** en los ajustes, en **Entrada de notas**, apaga los colores.

## Articulaciones, dinamicas y ligaduras

| Area | Funciones |
| --- | --- |
| Articulaciones | Staccato, staccatissimo, accent, marcato, tenuto, fermata. |
| Dinamicas | `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`. |
| Tie | Une con la siguiente nota de la misma altura. Atajo: `T`. |
| Slur | Liga expresiva sobre seleccion o siguiente nota. Atajo: `S`. |
| Notas guía (cue) | El comando correspondiente del Command Center hace pequeñas las notas seleccionadas. No suenan y están tanto en la partitura como en la parte: ambas muestran la misma música. |
| Grace note | `/` inserta una nota de adorno separada y sin tiempo antes del ancla, sin cambiar la nota principal; varias notas de adorno cortas ante una nota llevan una barra comun, y las flechas `←`/`→` las recorren en el orden en que suenan; admite inicios de compas y notation/TAB emparejados. |
| Tuplets | Seleccione una sola nota, acorde o silencio y divida su duracion con las relaciones 2:3 a 9:8 o `Cmd/Ctrl+2...9`; las unidades restantes son silencios editables. |

Algunos signos pueden ser solo visuales segun el motor de reproduccion.

Una dinámica para un rango seleccionado se pone una vez en cada pentagrama, en su primera nota, ya sea escrita, de la paleta o con una tecla; un regulador se dibuja una vez en cada pentagrama. Una articulación va en cada nota seleccionada y deja libres los silencios; solo el calderón va también en silencios.

Una línea de octava no cambia el sonido. Bajo `8va` las notas se escriben una octava más abajo de como suenan: bajan en el pentagrama al poner la línea y vuelven a subir al borrarla. `8vb` y las líneas de dos octavas (`15ma`, `15mb`) funcionan igual.

Un clic selecciona una línea de octava, de pedal o de texto. Sus extremos se arrastran a otra nota o se mueven con `Shift+Izquierda/Derecha`; `Supr` quita la línea entera y deja las notas. Una línea nueva en el mismo tiempo sustituye a la anterior.

## Barras, repeticiones y slashes

La paleta aplica barras regular, double, final, repeat start y repeat end al compas seleccionado. El Inspector agrega repeticiones y primeras/segundas casillas. La barra de entrada inserta slash ritmico o llena el compas con slashes (`Cmd/Ctrl+/`).

## Simbolos de acorde, letra y texto

Los diagramas de acorde de un archivo MusicXML abierto aparecen debajo del nombre de su acorde, en pantalla, al imprimir y en el PDF, y permanecen en el archivo. Al cambiar el nombre de un acorde o transportarlo se elimina su diagrama, que pertenecia al acorde anterior. En la tablatura, un pequeno circulo aparece sobre un armonico natural.

Con una nota seleccionada, `Cmd/Ctrl+K` abre un cursor de armonia directamente en la partitura. `Enter` aplica el acorde y `Escape` cancela. Sin seleccion de nota, `Cmd/Ctrl+K` sigue abriendo el Command Center. El Inspector agrega marcas de ensayo, texto de pentagrama, expresiones y letra. Para letra, selecciona una nota, escribe texto y numero de verso, y aplica la linea.

## Inspector

| Seccion | Funciones |
| --- | --- |
| Selection | Transponer rango, limpiar articulaciones, staccato/accent, agregar `mf`, slur. |
| Score Setup | Titulo, subtitulo, compositor, arreglista. |
| Key | Presets C, G, D, A, F y Bb mayor. |
| Repeats & Endings | Inicio/fin de repeticion, primera y segunda casilla. |
| Time & Clef | 4/4, 3/4, 6/8, 2/2; claves de sol, fa y alto. |
| Measure | Insertar/borrar compas, salto de sistema/pagina, espaciado. |
| Text & Rehearsal | Marcas de ensayo y texto. |
| Lyrics | Letra en notas seleccionadas. |
| Parts & Instruments | Nombre, abreviatura, instrumento, transposicion, extraccion de parte, presets de layout. |

El campo de clave (`Alt/Option+Shift+C`) acepta tambien `treble 8vb`, `bass 8va` o `treble 15ma`; la paleta tiene nueve claves.

La extraccion de parte abre una particella como partitura independiente.

## Paleta de edicion

La paleta izquierda se puede expandir, plegar o usar como rail de iconos. Incluye seleccion, transposicion por octava/semitono/tono/quinta, articulaciones, dinamicas, ties/slurs y barras. Las herramientas se activan cuando hay una seleccion compatible.

## Reproduccion

La reproduccion incluye play/pause (`Space`), stop, tempo, metronomo, salto con barra de progreso y cursor en la partitura. Si hay una nota seleccionada y la reproduccion esta detenida, Play empieza desde esa nota. El primer cargado de MIDI/soundfont puede tardar un momento.

Sonido: cada parte tiene su lugar en la imagen estereo y una parte de una reverberacion de sala comun. El volumen sigue las dinamicas escritas; se tocan acento, staccato, marcato y sforzato, y tambien el pedal de resonancia. Las notas largas de cuerdas, vientos y organo duran su valor escrito. Los pentagramas de percusion suenan con una bateria incorporada (notas General MIDI 35 a 81) y el clic del metronomo es un bloque de madera. Una nota pulsada suena de inmediato, a altura real en las partes transpositoras. Hay 22 sonidos de instrumento; un instrumento sin sonido propio recibe el mas cercano. La guitarra electrica suena con grabaciones de una Gretsch real en tres intensidades; una nota pulsada tiene todavia el sonido mas sencillo.

Arriba en el mezclador eliges la **Interpretación**. **Interpretada** toca como un musico: frases con una meta, tiempos fuertes y debiles, pequenas diferencias de tiempo y vibrato en las notas largas de guitarra, bajo, trompeta y trombon. El tempo no cambia y la partitura tampoco. **Como está escrita** toca cada nota exactamente como esta. La eleccion vale para todas las partituras de este dispositivo y para la exportacion de audio, y esta tambien en los ajustes, en la reproduccion.

## Asistente AI

La pestana AI abre el chat para trabajar sobre la partitura en lenguaje natural. Puedes describir cambios directamente o usar workflows slash como `/arrange`, `/analyze`, `/practice`, `/layout`, `/repair` y solicitudes de limpieza MIDI/import. Si hay una nota, rango, compas o parte seleccionada, el asistente recibe ese contexto y puede limitar la propuesta a la musica actual.

Las solicitudes de arreglo usan ahora el asistente de arreglos. Los planes de un proveedor se revisan con el critic y despues, si el contexto de la partitura lo permite, se materializan como voces escritas y simbolos de acorde. El resultado aparece como preview con operaciones preparadas, por ejemplo limpiar el rango de la voz destino, insertar las notas realizadas y agregar acordes; los pentagramas TAB de guitarra emparejados se reflejan cuando las notas son tocables.

Con una partitura abierta aparecen acciones rapidas de arreglo sobre el campo de texto: escritura a cuatro voces, voicing de jazz, bajo cifrado, rearmonizar, acompanamiento de piano, simbolos de acorde y revision de registro (etiquetas en ingles). Un clic envia la solicitud; `Alt/Option`+clic coloca el texto en el campo para editarlo. Limite: el asistente escribe en partes y pentagramas existentes y todavia no crea nuevos.

Los arreglos, cambios de layout y otros lotes con riesgo quedan protegidos por preview. La partitura no cambia cuando aparece la preview. Haz clic en **Apply** o escribe `apply` para escribir las operaciones en la partitura; haz clic en **Cancel** o escribe `cancel` para descartarlas. La preview lista compases afectados, riesgos, diagnosticos y el resumen de comandos preparados.

La configuracion de proveedores esta en **Ajustes → Asistente de IA**. Claude y Gemini necesitan sus API keys alli; Ollama usa tu servidor local de Ollama y puede usar modelos detectados o un `model:tag` personalizado. El proveedor y modelo elegidos aparecen en la cabecera y en las respuestas del asistente.

Con una clave de Ollama las peticiones van a ollama.com; sin clave, al Ollama de este ordenador. Si ollama.com rechaza la clave, el asistente lo dice. Una orden sencilla para toda la partitura, como «transponer a re mayor», no necesita proveedor: notas, acordes, armaduras y trastes la siguen, y un solo deshacer lo revierte. Lo mismo vale para borrar acordes cifrados, dinamica o letra: "borra todos los acordes", "quita la dinamica de los compases 5 a 8". Tambien escribe los acordes que nombres, una segunda voz ("una segunda voz una tercera mas abajo") y, bajo una melodia con acordes, un acompañamiento de piano. Las preguntas sobre la propia partitura (tonalidad, tempo, duracion, acordes o notas de un compas, ambito de un instrumento) se responden a partir de la partitura. Las pequeñas ordenes de cada dia tampoco necesitan proveedor, varias en una frase: tempo, titulo, compositor, dinamica, reguladores, articulaciones, calderones, letras de ensayo, repeticiones, "rit." o "pizz." en un lugar, compases añadidos o borrados, una parte o una mano a la octava ("sube la flauta una octava"). Con notas seleccionadas, "staccato" vale para la seleccion. "Deshaz eso" da un paso atras.

Si no hay proveedor configurado, si una llamada falla o si la solicitud coincide con un workflow local determinista, nex-note usa ayudas locales. Pueden analizar la partitura, sugerir versiones de practica, preparar previews de acordes o expresion, manejar arreglos simples y ejecutar limpieza de layout sin enviar la partitura a un proveedor cloud. Los fallbacks locales que cambian la partitura usan el mismo modelo preview/apply/cancel.

## Claude Desktop

La aplicación Claude de tu ordenador puede trabajar por ti en Nex Note, con tu cuenta de Claude y sin clave API: buscar, abrir y crear partituras, escribir y cambiar notas, mirar las páginas terminadas, reproducir y exportar.

1. Abre `nex-note.mcpb` con doble clic e instala la extensión en Claude Desktop.
2. En la aplicación de escritorio de Nex Note, abre **Ajustes > Asistente de IA** y activa **Los agentes de IA pueden trabajar en Nex Note**. Al principio está desactivado.
3. Pide algo a Claude, por ejemplo: «Abre mi vals, haz una copia un tono más arriba, revisa las páginas y dame un PDF».

Cada cambio aparece al instante en la ventana abierta, y un solo **Deshacer** lo revierte. Claude solo abre partituras de la biblioteca; antes guarda en ella la partitura abierta. Los archivos exportados (PDF, MusicXML, MIDI, audio, ABC, partes) van a la carpeta Descargas y nunca sustituyen a otro. Claude solo sobrescribe el archivo elegido con Guardar como si se lo pides. Lo que Claude lee de una partitura, las imágenes de sus páginas y los nombres de tu biblioteca se envían a Anthropic como parte de tu conversación. **Ayuda > Preguntar a Claude…** (`Cmd/Ctrl+Alt+C`) abre una conversación nueva en Claude Desktop con los compases seleccionados ya escritos; el mensaje lo envías tú. Nex Note debe estar en marcha; si solo está cerrada su ventana, se abre de nuevo cuando Claude la necesita. Con el ajuste desactivado, Claude no recibe nada más de Nex Note. Las versiones de navegador y iPad no tienen este ajuste.

## Otros agentes de IA

Codex, Gemini CLI, Kimi CLI, Claude Code, opencode y cualquier otro programa con MCP pueden hacer lo mismo que Claude Desktop. Activa el ajuste anterior; **Conectar un programa** muestra después el texto para copiar. También sirve un modelo solo: la línea con `ask --model <nombre> "…"` usa Ollama en este ordenador; con `--url` y la variable `NEX_NOTE_MODEL_KEY` usa DeepSeek, Kimi, Gemini u otro servicio compatible con OpenAI. Lo que lee un agente se envía al proveedor de su modelo; solo un modelo que se ejecuta en este ordenador lo deja aquí.

## Proveedores AI y benchmarks

nex-note admite Ollama, Claude, Gemini y Benchmark. Los modelos Ollama se eligen de la lista o se agregan como `model:tag`. Benchmark compara resultado, latencia, validez XML y operaciones. Benchmarks CLI: `npm run benchmark` y `npm run benchmark:quick`.

## Biblioteca y recientes

La Biblioteca guarda partituras en el almacenamiento local del navegador. Puedes abrir, marcar favoritos, filtrar, ver estadisticas, borrar una partitura o limpiar todo. Recent Files da acceso rapido a archivos recientes.

## Las mismas partituras en todos los dispositivos

La app del iPad y las apps para Mac, Windows y Linux pueden igualar sus bibliotecas mediante una carpeta compartida. La version del navegador no puede.

1. En el primer dispositivo, elige **Las mismas partituras en todos los dispositivos …** en la biblioteca o en la pantalla de inicio y una carpeta, por ejemplo una nueva en iCloud Drive.
2. Haz lo mismo en cada dispositivo y elige **la misma carpeta**.

Despues Nex Note sincroniza solo: al abrir la app, poco despues de cada cambio y cada diez segundos. La rapidez depende del proveedor de la carpeta. Tambien se actualiza una partitura abierta, pero no mientras escribes o escuchas.

- Si cambias una partitura en dos dispositivos a la vez, quedan **ambas versiones**. La mas antigua lleva el nombre de su dispositivo, por ejemplo `Vals (iPad)`.
- Papelera y favoritos valen en todas partes. Solo se borra en otros lo que tu borras definitivamente.
- Las partituras estan en la carpeta `Nex Note Sync`, y por tanto tambien en poder de su proveedor. **Detener** deja todo donde esta.

## Exportar y guardar

| Funcion | Resultado |
| --- | --- |
| Save as library score | Guarda en la biblioteca local. |
| Save project `.nxn` | Descarga un proyecto editable. |
| Exportar → MusicXML | Descarga `.mxl`. Con una parte en la pagina el menu tiene dos entradas: la parte sola, como archivo propio, y la partitura completa. |
| Exportar → Notacion ABC | Descarga `.abc` con todos los instrumentos y voces. |
| Abrir texto ABC | Convierte en partitura una melodia escrita como texto, por ejemplo por un chat. En la pantalla de inicio basta con pegarla. |
| Escribir una grabacion | Convierte en partitura una melodia grabada a una voz con metronomo: una grabacion de AmpBench o un archivo WAV con su tempo. |
| Exportar → Paquete de practica | Crea un pack JSON. |
| Print view / Print score | Abre vista de pagina o impresion del navegador. |

`Cmd/Ctrl+P` imprime las paginas; `Escape` o **Volver a la edición** sale de la vista de impresion. La vista continua llena la ventana y por eso corta las lineas en otros compases que la pagina; la vista de pagina y el modo Layout muestran las lineas de la impresion.

Una blanca en el tiempo 2 de 4/4 queda como una blanca, como en MuseScore. `Cmd/Ctrl+Shift+Flecha izquierda/derecha` amplia la seleccion por compases, con todas las voces de esos compases. En la letra cada silaba es un paso propio de Deshacer; un campo vaciado la quita. El texto de sistema esta una vez, sobre el primer pentagrama, y en todas las partes. Si una copia de dos pentagramas se pega en el pentagrama inferior de un piano, el inferior de la copia no tiene sitio: se omite y la barra de estado lo dice. Una silaba que ya existe se muestra en el campo y se queda si pasas con `Space`, `-` o `_`. El reloj y el tempo mostrados siguen las indicaciones de tempo; el control las cambia todas en la misma proporcion. Los nombres alemanes de acordes (`H7`, `Es7`) se escriben `B7` y `Eb7`. Un compas borrado deja su casilla y su repeticion al compas vecino.

Una letra sobre una nota seleccionada toma la octava mas cercana a esa nota. Una altura nueva vale para todas las notas ligadas a la seleccionada. `Delete` sobre los silencios de la voz 2, 3 o 4 quita esa voz del compas si no tiene notas en el. `/` sobre una nota de adorno anade otra delante de la misma nota principal. Un cambio de compas llega hasta la siguiente indicacion de compas; la musica posterior queda en sus compases. Un valor demasiado largo para el ultimo compas anade un compas y sigue con una ligadura. El swing vale tambien para el archivo MIDI; **Straight** lo quita. Un clic en una clave, una armadura, un compas, una barra de repeticion o una casilla selecciona solo ese signo y `Delete` lo quita; la musica sigue con la clave, la armadura o el compas anterior. `Delete` y `Cmd/Ctrl+X` sobre un rango o compases enteros se llevan los cifrados, los matices y los textos del pentagrama; el tempo, las letras de ensayo y los saltos quedan. Los silencios entre notas guia tambien son pequenos. `_` en el campo de la letra, tambien bajo una nota posterior sin silaba, prolonga la ultima silaba hasta alli. Una casilla `1.2.` antes de `3.` se toca otras tantas veces. `Shift+Delete` no cierra huecos dentro de un grupo irregular, solo con el grupo entero. `Cmd/Ctrl+D` repite la seleccion justo detras, como `R`. `ArrowUp`/`ArrowDown` mueven un silencio seleccionado un espacio; en el inspector, **Altura** hace lo mismo y **Auto** devuelve el lugar a la pagina. Un silencio oculto queda palido en la pantalla, tambien seleccionado. Las barras de `Cmd/Ctrl+/` son mudas. Una linea que pasa de un pentagrama del piano al otro sigue siendo una sola voz para las flechas, la copia, la letra y `Delete`.

MXL es el formato principal para MuseScore, Finale, Dorico y Sibelius.

## Layout y vista

**Modo escenario** en el menu `Ver` o en el Command Center muestra solo la partitura en toda la pantalla, con un tamano propio. Las flechas, las teclas de pagina, un pedal o un clic pasan sistemas enteros (tercio izquierdo: atras), Espacio reproduce, `+` y `-` cambian el tamano, `Escape` sale. Alli no se puede cambiar nada.

Zoom, modo de vista, Navigator, Find/Go to, Layout Cleanup, saltos de sistema/pagina, espaciado y presets `Compact`, `Balanced`, `Roomy`, `Choir` ayudan a preparar paginas legibles.

`Dos páginas una al lado de otra` en la barra del modo Layout pone dos paginas en cada fila. **Distancia entre sistemas** (a la derecha y en la configuracion de pagina del menu Archivo) fija en milimetros la separacion entre la ultima linea de un sistema y la primera del siguiente; los signos intermedios pueden necesitar mas espacio. `Automática` lo deja a la pagina. El valor se escribe en el archivo MusicXML, y tambien cuenta el de un archivo de otro programa. Desde la segunda pagina, el numero de pagina aparece al pie, en el lado exterior.

Una parte tiene el tamaño de pentagrama habitual de 7 mm, aunque la partitura tenga uno pequeño. El papel, los márgenes, el tamaño y los saltos que se ponen mientras se muestra una parte valen solo para ella.

## Undo, Redo e historial

Undo: `Cmd/Ctrl+Z`. Redo: `Cmd/Ctrl+Shift+Z` o `Cmd/Ctrl+Y`. El historial guarda hasta 1000 pasos, y al menos 100 en una partitura muy larga.

## Debug y reportes

En modo debug, `Report bug` exporta un paquete con partitura, estado runtime, acciones recientes e informes Markdown/JSON. Doctor Mode y herramientas visuales ayudan a diagnosticar entrada de notas, ritmo, layout y grilla semantica.

## Limites conocidos

La calidad AI depende del proveedor y modelo. PDF depende de Audiveris. MSCZ, GuitarPro y MIDI dependen de MuseScore CLI. Algunos signos son solo visuales para playback. Los presets de Sibelius y Finale no cubren todas las teclas de esos programas, por ejemplo las de filtros y cabezas de nota; ver [keyboard-shortcuts.md](./keyboard-shortcuts.md).
