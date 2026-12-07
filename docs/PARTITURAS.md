# Tipos de partitura por instrumento

Cada instrumento se escribe con un sistema de notación distinto. Este documento resume los sistemas
que usa la música actual y cuáles implementa el editor de partituras de **Beatmaps para Covers**.

## 1. Sistemas de notación

| Sistema | Cómo se lee | Instrumentos típicos | En la app |
|---|---|---|---|
| **Pentagrama en clave de sol** (𝄞) | 5 líneas; la 2.ª línea (desde abajo) es Sol 4. Notas agudas y medias. | Voz, violín, flauta, quena, zampoña, trompeta, saxofón, clarinete, mandolina, charango (escritura) | Sí |
| **Clave de sol octavada** (𝄞₈) | Igual que la de sol, pero suena **una octava más grave** de lo escrito. | Guitarra, voz de tenor, ukelele barítono | Sí (guitarra, requinto) |
| **Pentagrama en clave de fa** (𝄢) | 5 líneas; la 4.ª línea es Fa 3. Notas graves. | Bajo, contrabajo, violonchelo, fagot, trombón, tuba, **timbales de orquesta**, voz de bajo | Sí |
| **Clave de do en 3.ª** (𝄡) | La 3.ª línea es Do 4. Registro medio. | Viola | Sí |
| **Sistema de piano** (gran pentagrama) | Dos pentagramas unidos: sol arriba (mano derecha) y fa abajo (mano izquierda). | Piano, teclado, órgano, arpa, marimba | Sí |
| **Pentagrama de percusión** (𝄥) | 5 líneas sin altura: cada **línea o espacio es un elemento** del set; cabezas en "x" para platillos. | Batería, timbales latinos, congas, cajón, bombo legüero | Sí |
| **Percusión de una línea** | Una sola línea: solo importa el ritmo (arriba/abajo de la línea = golpe distinto). | Pandereta, maracas, claves, güiro, cencerro, tinya, wankara, chajchas | Sí |
| **Tablatura** (TAB) | Una línea por cuerda (arriba la más aguda); el número indica el **traste**. | Guitarra, bajo, charango, ukelele, mandolina | Sí |
| **Notación de barras** (slash / rítmica) | Barras diagonales en la 3.ª línea: indica el ritmo del rasgueo, no las notas. | Guitarra rítmica, charango rasgueado | Sí |
| Cifrado americano (acordes) | Letras sobre el pentagrama: C, Am, G7… | Acompañamiento | No (futuro) |
| Cifrado / tablatura para teclado, partitura gráfica | Sistemas especiales | Música contemporánea | No |

### Instrumentos transpositores

Algunos instrumentos **se escriben en otra altura** de la que suenan. La app guarda siempre la nota real
(concierto) y la dibuja en su altura escrita, como en una partitura de atril:

| Instrumento | Se escribe | Ejemplo |
|---|---|---|
| Guitarra, requinto | 1 octava más aguda (clave de sol octavada) | Mi 3 sonando → Mi 4 escrito |
| Bajo eléctrico, contrabajo | 1 octava más aguda | Mi 1 sonando → Mi 2 escrito |
| Trompeta y clarinete en Si♭ | 1 tono (2 semitonos) más aguda | Si♭ sonando → Do escrito |
| Saxo alto (Mi♭) | Sexta mayor (9 semitonos) más aguda | |
| Saxo tenor (Si♭) | Novena mayor (14 semitonos) más aguda | |
| Flautín (piccolo) | 1 octava más grave | |
| Glockenspiel | 2 octavas más grave | |

Cada pista tiene la opción **"Notación transpositora"** para ver la nota escrita (activada) o la real.

### Pentagrama de batería (posiciones estándar)

| Posición | Elemento | Cabeza |
|---|---|---|
| Encima del pentagrama (La 5) | Crash | x |
| 1.ª línea adicional (Sol 5) | Hi-hat cerrado / abierto (con "o") | x |
| 5.ª línea (Fa 5) | Ride | x |
| 4.º espacio (Mi 5) | Tom 1 (agudo) | normal |
| 4.ª línea (Re 5) | Tom 2 (medio) | normal |
| 3.er espacio (Do 5) | Caja (redoblante) | normal |
| Cruz en 3.er espacio | Rimshot / aro | x |
| 2.º espacio (La 4) | Tom de piso | normal |
| 1.er espacio (Fa 4) | Bombo | normal |
| Debajo (Re 4) | Hi-hat con pie | x |

### Figuras rítmicas (duración)

| Figura | Nombre | Pulsos (en 4/4) |
|---|---|---|
| 𝅝 | Redonda | 4 |
| 𝅗𝅥 | Blanca | 2 |
| ♩ | Negra | 1 |
| ♪ | Corchea | ½ |
| 𝅘𝅥𝅯 | Semicorchea | ¼ |
| 𝅘𝅥𝅰 | Fusa | ⅛ |

Modificadores: **puntillo** (×1,5), **doble puntillo** (×1,75), **tresillo** (×⅔). Cada figura tiene su **silencio** equivalente.

## 2. Cómo funciona en la app

- **Interruptor "Línea de tiempo / Partitura"** (barra superior, tecla `V`): cambia la línea de tiempo por la partitura y el panel inferior por la paleta de notas.
- **Notación proporcional**: cada nota se coloca en el momento exacto en que suena, sobre la misma escala de tiempo que la canción; los compases salen del BPM y el compás del beatmap. Así la partitura queda sincronizada con el audio y el cabezal recorre las notas en tiempo real.
- **Las notas se guardan por pulso** (no por milisegundo): si cambias el BPM o el inicio, la partitura se mueve con la rejilla.
- **Reproducción**: con "Sonido de la partitura" activado, cada pista suena con un sintetizador acorde a su instrumento mientras corre la canción.
- **Guardado**: la partitura va dentro del documento JSONB del beatmap (`data.score`) en PostgreSQL, con versiones, deshacer/rehacer y autoguardado como el resto.

Consulta de ejemplo:

```sql
-- Beatmaps que tienen una pista de batería
SELECT id, name FROM beatmaps WHERE data @> '{"score":{"tracks":[{"instrument":"bateria"}]}}';
```
