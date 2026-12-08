# Guía segura: estimar el tamaño de Firestore

Esta guía sirve para ejecutar `scripts/estimate-firestore-size.mjs` desde un ordenador propio. La consulta está diseñada para leer documentos y calcular una **estimación**, no para modificar la base de datos.

## Antes de empezar

- Comprueba que estás trabajando en este repositorio independiente: `altamira-sincronizacion-ffcv`.
- No necesitas abrir, modificar ni desplegar `App-Altamira`.
- No actives el plan Blaze ni habilites facturación para realizar esta comprobación.
- La ejecución consume lecturas de Firestore y puede generar consumo de cuota Spark. El script limita por defecto el recorrido a 500 documentos.
- No compartas credenciales, archivos de claves, resultados que contengan datos personales ni capturas donde aparezcan secretos.

## 1. Preparar el entorno local

Necesitas Node.js 20 o posterior.

Clona este repositorio y entra en su carpeta:

```bash
git clone https://github.com/cd-rafael-altamira-picanya-fs/altamira-sincronizacion-ffcv.git
cd altamira-sincronizacion-ffcv
```

Instala Firebase Admin localmente:

```bash
npm init -y
npm install firebase-admin
```

Estos comandos solo preparan tu copia local del repositorio. No cambian Firebase ni despliegan la aplicación.

## 2. Preparar una credencial de solo lectura

**No utilices una clave de administrador con permisos de escritura si puedes evitarlo.**

La opción recomendada es una identidad de servicio dedicada, autorizada únicamente con el rol de lectura de Firestore/Datastore (**Cloud Datastore Viewer**, `roles/datastore.viewer`) en el proyecto correcto.

La creación y asignación de una identidad o clave puede requerir permisos de administración. Si no tienes claro cómo hacerlo, detente y pide ayuda antes de cambiar IAM.

Si ya dispones de una credencial de solo lectura en un archivo JSON, guárdala fuera del repositorio, por ejemplo:

- Windows: `C:\\Users\\TU_USUARIO\\firebase-secrets\\firestore-reader.json`
- macOS/Linux: `~/firebase-secrets/firestore-reader.json`

No guardes ese archivo dentro de la carpeta clonada, no lo subas a GitHub y no lo envíes por correo o chat.

**No copies automáticamente la variable secreta de Vercel ni descargues o reutilices una clave privilegiada sin comprobar antes sus permisos.** El secreto de Preview no se incorpora a este repositorio.

## 3. Ejecutar la consulta

Abre una terminal en la carpeta del repositorio y carga la credencial solo en la sesión actual.

### Windows PowerShell

Sustituye la ruta por la ubicación real del archivo:

```powershell
$env:FIREBASE_SERVICE_ACCOUNT = Get-Content -Raw "C:\Users\TU_USUARIO\firebase-secrets\firestore-reader.json"
node .\scripts\estimate-firestore-size.mjs
Remove-Item Env:\FIREBASE_SERVICE_ACCOUNT
```

### macOS o Linux

Sustituye la ruta por la ubicación real del archivo:

```bash
export FIREBASE_SERVICE_ACCOUNT="$(cat "$HOME/firebase-secrets/firestore-reader.json")"
node ./scripts/estimate-firestore-size.mjs
unset FIREBASE_SERVICE_ACCOUNT
```

El script no imprime el contenido de los documentos ni la credencial. Si aparece un error de permisos, no amplíes los permisos a escritura para solucionarlo: detente y revisa la identidad y el proyecto seleccionados.

## 4. Entender el resultado

El programa muestra:

- `documentosLeidos`: documentos leídos durante el recorrido.
- `bytesEstimadosDocumentos`, `kibibytesEstimados` y `mebibytesEstimados`: tamaño estimado del contenido de documentos.
- `desglosePorColeccion`: estimación agrupada por colección.
- `limiteAlcanzadoOPosibleTruncamiento`: indica si el límite pudo impedir revisar todos los documentos.

Si el indicador de truncamiento es `true`, el resultado es una muestra parcial y **no** debe interpretarse como el total de la base de datos.

## 5. Qué mide y qué no mide

Esta herramienta suma una estimación del nombre de cada documento, los nombres de campos y sus valores. No es una medición oficial de almacenamiento facturable. No reproduce necesariamente todos los detalles internos de serialización y no incluye con exactitud índices, réplicas ni metadatos internos de Firestore.

Por tanto, sirve para obtener una orientación sobre el tamaño de los documentos, pero no para certificar el uso total frente al límite de almacenamiento de Spark.

## 6. Después de ejecutarla

1. Comprueba que la variable de entorno se ha eliminado de la sesión (`Remove-Item Env:FIREBASE_SERVICE_ACCOUNT` en PowerShell o `unset FIREBASE_SERVICE_ACCOUNT` en macOS/Linux).
2. Guarda la clave fuera del repositorio y protégela. Si era temporal, revócala desde Google Cloud IAM y elimina la copia local de forma segura.
3. No publiques la salida completa si pudiera revelar nombres de colecciones o información del club. Para revisar el resultado, comparte solo el resumen numérico, sin credenciales ni documentos.
4. No actives sincronización automática basándote únicamente en esta estimación.

## Garantía de alcance

Esta guía y el script pertenecen únicamente al repositorio independiente `altamira-sincronizacion-ffcv`. No requieren cambios en `App-Altamira`, en la rama `pruebas` ni en producción. La consulta no contiene operaciones de escritura o eliminación, pero sí realiza lecturas y puede consumir cuota de Firestore.
